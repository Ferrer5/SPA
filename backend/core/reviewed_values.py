"""Compare Director-reviewed values inside the same transaction as the write."""
import json

from rest_framework.response import Response

from .models import (BreakPeriod, ClassType, Program, Room, SchedulingSettings, SchoolSettings,
                     Semester, Subject, Teacher)


# Compare editable fields only. Changes to derived labels, counts or teaching
# suggestions should never force a director to resubmit a different form.
FIELDS = {
    Teacher: ('first_name', 'middle_initial', 'last_name', 'is_active'),
    Room: ('name', 'is_active'),
    Subject: ('code', 'title', 'lab_units', 'lec_units', 'is_active'),
    Program: ('program_code', 'program_title'),
    SchoolSettings: ('campus_name', 'school_address'),
    SchedulingSettings: ('lec_minutes_per_unit', 'lab_minutes_per_unit'),
    Semester: ('term', 'name'),
    ClassType: ('name', 'starts_at', 'ends_at'),
    BreakPeriod: ('class_type', 'break_name', 'start_time', 'end_time'),
}


def changed_record(request, instance, serializer):
    if type(instance) not in FIELDS:
        return None
    current = serializer(instance).data
    previous = request.data.get('previous') if isinstance(request.data, dict) else None
    if isinstance(previous, str):
        try:
            previous = json.loads(previous)
        except ValueError:
            previous = None
    if not isinstance(previous, dict) or previous.get('id') != instance.pk:
        return Response({'detail': 'Reopen this record to review the current values before saving.'}, status=409)
    changed = [key for key in FIELDS[type(instance)] if previous.get(key) != current[key]]
    if changed:
        return Response({'detail': 'This record changed while you were editing. Compare the values before saving.',
                         'current': current, 'changed': changed}, status=409)
    return None


def selection_values(subjects, rates):
    return {
        'subjects': {str(s.pk): {key: getattr(s, key) for key in ('code', 'title', 'lec_units', 'lab_units')}
                     for s in subjects},
        'lec_minutes_per_unit': rates.lec_minutes_per_unit,
        'lab_minutes_per_unit': rates.lab_minutes_per_unit,
    }


def changed_selection(additions, previous, rates):
    if additions:
        current = selection_values(additions, rates)
        if current != previous:
            return Response({'detail': 'Selected subjects or conversion rates changed. Review them before saving.',
                             'selection_review': current}, status=409)
    return None
