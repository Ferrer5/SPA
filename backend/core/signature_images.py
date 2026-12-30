"""Private handwritten images. Nothing in this module is served through MEDIA_URL."""
import base64
import binascii
import hashlib
from io import BytesIO
import json

from PIL import Image, ImageOps
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from .director import Conflict, record
from .models import Official, SignatoryAssignment, SignatorySnapshot, SignatureAsset
from .print_assets import print_assets
from .serializers import SignatoryTextField
from .signatories import ROLES, defaults_for

PLACEMENT = {'scale': 85, 'offset_x': 0, 'offset_y': 0}
ROLE_LABELS = {key: label for key, _, label, _ in ROLES}


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def settings_data(user):
    assigned = {a.role: a for a in SignatoryAssignment.objects.select_related('official')}
    defaults = defaults_for(user, assigned.values())
    rows = []
    for key in reversed(ROLE_LABELS):
        row = assigned.get(key)
        rows.append(dict(role=key, full_name=defaults[key+'_full_name'], position=defaults[key+'_position'],
                         official_id=row.official_id if row else None, asset_id=row.asset_id if row else None,
                         **{k: getattr(row, k, v) for k, v in PLACEMENT.items()}))
    return {'roles': rows, 'revision': digest(rows),
            'officials': list(Official.objects.order_by('full_name', 'position').values('id', 'full_name', 'position'))}


def clean_png(value):
    if not isinstance(value, str) or len(value) > 2 * 1024 * 1024:
        raise ValidationError({'detail': 'Choose a PNG or JPG up to 1.5 MB.'})
    try:
        raw = base64.b64decode(value, validate=True)
        with Image.open(BytesIO(raw), formats=['PNG', 'JPEG']) as source:
            if source.width * source.height > 8_000_000 or getattr(source, 'is_animated', False):
                raise ValidationError({'detail': 'Use one still image up to 8 megapixels.'})
            source.load()
            image = ImageOps.exif_transpose(source).convert('RGBA')
            image.thumbnail((1200, 500), Image.Resampling.LANCZOS)
            # Strip metadata, original encodings and filenames before storing the pixels.
            image.info.clear()
            on_white = Image.new('RGB', image.size, 'white')
            on_white.paste(image, mask=image.getchannel('A'))
            if all(low == high for low, high in on_white.getextrema()):
                raise ValidationError({'detail': 'The image is blank. Choose a visible signature.'})
            out = BytesIO()
            image.save(out, 'PNG')
            return out.getvalue()
    except (Image.DecompressionBombError, OSError, SyntaxError, ValueError, binascii.Error, OverflowError) as exc:
        raise ValidationError({'detail': 'Choose a valid PNG or JPG signature image.'}) from exc


class AssignmentInput(serializers.Serializer):
    role = serializers.ChoiceField(choices=list(ROLE_LABELS))
    full_name = SignatoryTextField()
    position = SignatoryTextField()
    revision = serializers.CharField()
    mode = serializers.ChoiceField(choices=['keep', 'upload', 'reuse', 'none'])
    scale = serializers.IntegerField(min_value=30, max_value=100, default=85)
    offset_x = serializers.IntegerField(min_value=-50, max_value=50, default=0)
    offset_y = serializers.IntegerField(min_value=-50, max_value=50, default=0)


def update_assignment(request):
    form = AssignmentInput(data=request.data)
    form.is_valid(raise_exception=True)
    values = form.validated_data
    key, mode = values['role'], values['mode']
    if settings_data(request.user)['revision'] != values['revision']:
        raise Conflict('Signatories changed. Close the editor and refresh before saving.')
    old = SignatoryAssignment.objects.select_for_update().filter(role=key).first()
    official, _ = Official.objects.get_or_create(full_name=values['full_name'], position=values['position'])
    asset_id = None
    if mode in ('reuse', 'upload') and request.data.get('authorized') is not True:
        raise ValidationError({'detail': 'Confirm permission to use the signature for this role.'})
    if mode == 'upload':
        asset_id = SignatureAsset.objects.create(official=official, png=clean_png(request.data.get('image'))).pk
    elif mode == 'reuse':
        source = request.data.get('source_role')
        if not isinstance(source, str) or source == key or source not in ROLE_LABELS:
            raise ValidationError({'detail': 'Choose another role for this official.'})
        linked = SignatoryAssignment.objects.filter(role=source, official=official, asset__official=official).first()
        if not linked:
            raise Conflict('Only an active signature for this exact official and position can be reused.')
        asset_id = linked.asset_id
    elif mode == 'keep':
        if not old or not old.asset_id or old.official_id != official.pk:
            raise Conflict('Changing the official requires a new signature or an unsigned assignment.')
        asset_id = old.asset_id
    elif old and old.asset_id and request.data.get('confirm_remove') is not True:
        raise ValidationError({'detail': 'Confirm removal of the current signature.'})
    layout = {k: values[k] for k in PLACEMENT} if asset_id else PLACEMENT
    SignatoryAssignment.objects.update_or_create(role=key, defaults={
        'official': official, 'asset_id': asset_id, **layout,
    })
    record(request, 'Signatory updated', f'{ROLE_LABELS[key]} · official #{official.pk} · {mode} · '
           + (f'image #{asset_id}' if asset_id else 'unsigned'))
    return settings_data(request.user)


def matched_assignments(section):
    return {a.role: a for a in SignatoryAssignment.objects.select_related('official').filter(asset__isnull=False)
            if a.role in ROLE_LABELS and a.official.full_name == getattr(section, a.role+'_full_name')
            and a.official.position == getattr(section, a.role+'_position')}


def signature_state(section):
    if not any(getattr(section, key+'_full_name') for key in ROLE_LABELS):
        assigned = {}
    elif section.status == 'Published':
        assigned = {s.role: s for s in section.signatory_snapshots.filter(asset__isnull=False)}
    else:
        assigned = matched_assignments(section)
    # Bind the review to the exact versions and coordinates, without returning any images.
    versions = {key: [a.asset_id, a.scale, a.offset_x, a.offset_y] for key, a in assigned.items()}
    return {'available': sorted(versions), 'revision': digest(versions)}


def freeze_signatures(section, user, authorize, state, print_digest):
    if type(authorize) is not bool:
        raise ValidationError({'detail': 'Choose signed or unsigned printing.'})
    images = matched_assignments(section) if authorize else {}
    if authorize and (not print_digest or set(images) != set(ROLE_LABELS) or signature_state(section) != state):
        raise Conflict('Recheck the three signatories and their signature images before authorizing.')
    section.signatory_snapshots.all().delete()
    for key in ROLE_LABELS:
        image = images.get(key)
        SignatorySnapshot.objects.create(
            curriculum=section, role=key, full_name=getattr(section, key+'_full_name'),
            position=getattr(section, key+'_position'), asset_id=image.asset_id if image else None,
            authorized_by=user if image else None, print_digest=print_digest if image else '',
            **{k: getattr(image, k, v) for k, v in PLACEMENT.items()})
    return ', '.join(f'{label} #{images[key].asset_id}' for key, label in ROLE_LABELS.items()) if authorize else ''


def verified_document(section, dto, *, include_images=False):
    if section.status != 'Published':
        raise Conflict('Drafts are unsigned.')
    entries = section.signatory_snapshots.select_related('asset__official')
    if not include_images:
        entries = entries.defer('asset__png')
    signed = {s.role: s for s in entries if s.asset_id and s.authorized_by_id}
    if set(signed) != set(ROLE_LABELS):
        raise Conflict('This schedule was published for physical signing.')
    fingerprint = digest(dto)
    # Only the exact previously authorized layout may carry its original ink.
    # The first layout used major/assignment. Its successor used programTitle.
    if any(entry.print_digest != fingerprint for entry in signed.values()):
        original = dict(dto, assets=print_assets(original=True))
        del original['layoutVersion']
        previous = original.copy()
        del previous['major'], previous['assignment']
        del original['programTitle']
        for candidate in (previous, original):
            candidate_digest = digest(candidate)
            if all(entry.print_digest == candidate_digest for entry in signed.values()):
                dto, fingerprint = candidate, candidate_digest
                break
    for entry in signed.values():
        official = entry.asset.official
        if (entry.print_digest != fingerprint or entry.full_name != official.full_name
                or entry.position != official.position):
            raise Conflict('The printed details changed. Recheck the schedule and authorize it again.')
    return dto, signed


def signed_copy(section, dto):
    dto, signed = verified_document(section, dto, include_images=True)
    for key, entry in signed.items():
        dto['signatories'][ROLE_LABELS[key]]['signature'] = {
            'src': 'data:image/png;base64,' + base64.b64encode(entry.asset.png).decode('ascii'),
            **{k: getattr(entry, k) for k in PLACEMENT},
        }
    return dto
