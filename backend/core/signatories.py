from .models import Approver, Checker, Maker, SignatoryAssignment, _normalize_person


ROLES = (
    ('approver', Approver, 'Approved', 'OIC-Campus Director'),
    ('checker', Checker, 'Certified True & Correct', 'Dean of Instruction'),
    ('maker', Maker, 'Prepared by', 'OIC-Campus Director'),
)


def defaults_for(user, assignments=None):
    defaults = {}
    if assignments is None:
        assignments = SignatoryAssignment.objects.select_related('official')
    assigned = {a.role: a.official for a in assignments}
    for key, _, _, position in ROLES:
        person = assigned.get(key)
        defaults[key + '_full_name'] = (person.full_name if person else
                                        user.get_full_name().strip() if key == 'maker' else '')
        defaults[key + '_position'] = person.position if person else position
    return defaults


def select_signatories(fields):
    """Called inside the director's locked curriculum creation transaction."""
    selected = {}
    for key, model, _, _ in ROLES:
        name = fields[key + '_full_name']
        position = fields[key + '_position']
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
