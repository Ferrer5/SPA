"""Published display values. Keep the v1 schema compatible with migration 0018."""


def publication_values_v1(section, school, meetings, periods, *, signed):
    shift = section.class_type
    program = section.program
    context = {
        'program_code': program.program_code if program else '',
        'program_title': program.program_title if program else '',
        'shift': {'id': shift.pk, 'name': shift.name, 'starts_at': shift.starts_at.isoformat(),
                  'ends_at': shift.ends_at.isoformat()},
        'breaks': [{'id': p.pk, 'class_type': p.class_type_id, 'break_name': p.break_name,
                    'start_time': p.start_time.isoformat(), 'end_time': p.end_time.isoformat()} for p in periods],
    }
    # Signed prints must still verify their live protected references. Keep non-printed
    # directory labels stable for the public timetable even if they change later.
    if signed:
        context['signed'] = True
    else:
        context.update(campus=school.campus_name, location=school.school_address,
                       rooms={str(m.room_id): m.room.name for m in meetings})
    return context
