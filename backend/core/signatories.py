from .models import Approver, Checker, Maker, _normalize_person


ROLES = (
    ('approver', Approver, 'Approved', 'OIC-Campus Director'),
    ('checker', Checker, 'Certified True & Correct', 'Dean of Instruction'),
    ('maker', Maker, 'Prepared by', 'OIC-Campus Director'),
)


def defaults_for(user):
    defaults = {}
    for key, model, _, position in ROLES:
        latest = model.objects.filter(status='latest').first()
        name = latest.full_name if latest else ''
        if key == 'maker':
            name = user.get_full_name().strip() or name
        defaults[key + '_full_name'] = name
        defaults[key + '_position'] = latest.position if latest else position
    return defaults


def select_signatories(fields):
    """Called inside the director's locked curriculum creation transaction."""
    selected = {}
    for key, model, _, _ in ROLES:
        name = fields[key + '_full_name']
        position = fields[key + '_position']
        if not name:
            fields[key + '_position'] = ''
            continue
        person, _ = model.objects.get_or_create(
            normalized_full_name=_normalize_person(name),
            normalized_position=_normalize_person(position),
            defaults={'full_name': name, 'position': position},
        )
        if person.status != 'latest':
            previous = model.objects.select_for_update().filter(status='latest').first()
            if previous:
                previous.status = None
                previous.save(update_fields=['status', 'updated_at'])
            person.status = 'latest'
            person.save(update_fields=['status', 'updated_at'])
        selected[key] = person
    return selected


def snapshots(curriculum):
    return {
        role: {
            'name': getattr(curriculum, key + '_full_name'),
            'position': getattr(curriculum, key + '_position'),
        }
        for key, _, role, _ in ROLES
    }
