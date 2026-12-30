"""Director-facing checks on the same semester snapshot used to publish."""

from .serializers import effective_code
from .signatories import ROLES


def validation(section):
    issues = {key: [] for key in ('details', 'subjects', 'instructors', 'hours', 'instructor_conflicts',
                                  'room_conflicts', 'section_conflicts', 'break_conflicts', 'signatories')}
    if not section.name.strip() or section.student_count is None or not section.class_type_id or not section.semester_id:
        issues['details'].append('Complete the curriculum name, student count, class type and term.')
    if not section.adviser.is_active:
        issues['details'].append('Choose an active adviser.')
    for role, _, label, _ in ROLES:
        if any(not any(c.isalpha() for c in getattr(section, role + field))
               for field in ('_full_name', '_position')):
            issues['signatories'].append(f'{label} needs a name and position.')

    items = section.curriculum_subjects.all()
    if not items:
        issues['subjects'].append('Select at least one subject.')
    required = scheduled = components = assigned = bookings = 0
    for item in items:
        code = effective_code(item)
        meetings = item.meetings.all()
        bookings += len(meetings)
        if not item.required_minutes('LEC') and not item.required_minutes('LAB'):
            issues['subjects'].append(f'{code} has no required hours. Check its saved units.')
        for key, messages in item.review_errors.items():
            issues[key].extend(f'{code} · {message}' for message in messages)
        for kind in ('LEC', 'LAB'):
            target = item.required_minutes(kind)
            actual = target - item.balances[kind]
            scheduled += actual
            required += target
            if target != actual:
                issues['hours'].append(f'{code} {kind} · {abs(target - actual)} minutes '
                                       + ('remaining.' if actual < target else 'over the requirement.'))
            if target:
                components += 1
                team = item.instructors_for(kind)
                ids = {t.pk for t in team}
                if not team or not all(t.is_active for t in team):
                    issues['instructors'].append(f'{code} {kind} needs an active instructor.')
                elif any(m.component == kind and m.instructor_id not in ids for m in meetings):
                    issues['instructors'].append(f'{code} {kind} has a meeting with a different instructor. '
                                                 'Correct the class meeting before publishing.')
                else:
                    assigned += 1

    def state(key, errors):
        if errors:
            return 'attention'
        if (key.endswith('_conflicts') and not bookings) or (key in ('hours', 'instructors') and not components):
            return 'pending'
        return 'pass'

    return {
        'checks': {key: {'state': state(key, errors), 'issues': sorted(set(errors))}
                   for key, errors in issues.items()},
        'scheduled_minutes': scheduled, 'required_minutes': required,
        'assigned': assigned, 'components': components,
    }
