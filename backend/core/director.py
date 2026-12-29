"""Transaction and authorization helpers shared by the director's write endpoints."""
from functools import wraps

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response

from .models import Curriculum, DirectorActivity, Meeting, Room, SchoolYear, Semester, Teacher


class Conflict(APIException):
    status_code = 409


def editable(year):
    if year.locked or year.archived:
        raise Conflict(f'{year.name} is read-only. Restore or unlock the school year first.')


def draft(section):
    editable(section.semester.school_year)
    if section.status != 'Draft':
        raise Conflict(f'Unpublish {section.name} before making this change.')


def record(request, action, description):
    DirectorActivity.objects.create(director=request.user, action=action, description=description)


def check_target(view, args, data):
    # Include the older endpoints so that a stale tab cannot bypass a lock.
    terms = Semester.objects.all()
    if view == 'semester_list_create':
        pk = data.get('school_year') if isinstance(data, dict) else None
        if not str(pk).isascii() or not str(pk).isdigit() or len(str(pk)) > 18:
            raise ValidationError({'school_year': 'Choose a school year.'})
        terms = SchoolYear.objects.filter(pk=pk)
        for year in terms:
            editable(year)
        return
    if view == 'semester_detail':
        terms = terms.filter(pk=args['item_id'])
    elif 'semester_id' in args:
        terms = terms.filter(pk=args['semester_id'])
    elif 'curriculum_id' in args:
        terms = terms.filter(curricula=args['curriculum_id'])
    elif 'curriculum_subject_id' in args or view == 'curriculum_subject_detail':
        terms = terms.filter(curricula__curriculum_subjects=args.get('curriculum_subject_id', args.get('item_id')))
    elif 'meeting_id' in args:
        terms = terms.filter(curricula__curriculum_subjects__meetings=args['meeting_id'])
    else:
        return
    for term in terms.select_related('school_year'):
        editable(term.school_year)
        if view == 'semester_detail' and Curriculum.objects.filter(semester=term, status='Published').exists():
            raise Conflict('This term appears on published schedules. Unpublish them before editing.')


def managed_write(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if request.method in ('GET', 'HEAD', 'OPTIONS'):
            return view(request, *args, **kwargs)
        try:
            with transaction.atomic():
                # Serialize changes from multiple tabs, including lock and publish.
                get_user_model().objects.select_for_update().get(pk=request.user.pk)
                check_target(view.__name__, kwargs, request.data)
                response = view(request, *args, **kwargs)
                if 200 <= response.status_code < 300:
                    body = getattr(response, 'data', None)
                    pk = body.get('id') if isinstance(body, dict) else None
                    description = request.path.split('/management/')[-1].strip('/')
                    if pk and request.method == 'POST':
                        description += f' · #{pk}'
                    verb = {'POST': 'Created', 'PATCH': 'Edited', 'PUT': 'Updated', 'DELETE': 'Removed'}[request.method]
                    resource = description.split('/')[0].replace('-', ' ')
                    action = {
                        'curriculum_publish': 'Published curriculum', 'subjectcodes_confirm': 'Imported subjects',
                        'curriculum_subject_sync': 'Updated subjects', 'curriculum_subject_meeting_list_create': 'Added meeting',
                        'curriculum_subject_list_create': 'Added subject', 'semester_curriculum_list_create': 'Created curriculum',
                    }.get(view.__name__, verb + ' · ' + resource)
                    # The role editor already records the role, official and exact image version.
                    if view.__name__ != 'schedule_signatories':
                        record(request, action, description)
                else:
                    transaction.set_rollback(True)
                return response
        except IntegrityError:
            return Response({'detail': 'A linked record changed or a duplicate exists. Refresh and retry.'}, status=409)
    return wrapped


def protect_bookings(model, ids):
    if model not in (Teacher, Room):
        return
    field = 'instructor_id__in' if model == Teacher else 'room_id__in'
    if Meeting.objects.filter(
        Q(curriculum_subject__curriculum__semester__school_year__archived=False) |
        Q(curriculum_subject__curriculum__status='Published'), **{field: ids},
    ).exists():
        raise Conflict('This record has booked meetings. Unpublish or transfer the affected classes first.')
    if model == Teacher and Curriculum.objects.filter(
        Q(adviser_id__in=ids) | Q(curriculum_subjects__lec_instructor_id__in=ids) |
        Q(curriculum_subjects__lab_instructor_id__in=ids), semester__school_year__archived=False,
    ).exists():
        raise Conflict('This teacher is still assigned. Change the adviser or instructor first.')
