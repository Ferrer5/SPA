"""Build the same review payloads as the Director forms in integration tests."""
import json
import re

from rest_framework.test import APIClient

from .models import Room, SchedulingSettings, Subject
from .reviewed_values import selection_values


class ReviewedClient(APIClient):
    """Read the initial state for ordinary record edits. Stale-write tests use raw APIClient."""
    def _record(self, path, data, options):
        if not re.fullmatch(r'/api/management/(?:(?:subjects|programs|teachers|rooms|semesters|class-types|'
                            r'break-periods)/[0-9]+|settings|scheduling-settings)/', path):
            return data
        original = self.get(path)
        if original.status_code != 200:
            return data
        previous = original.json()
        if options.get('format') == 'multipart':
            previous = json.dumps(previous)
        else:
            options.setdefault('format', 'json')
        return {'previous': previous, **(data or {})}

    def patch(self, path, data=None, **options):
        return super().patch(path, self._record(path, data, options), **options)

    def put(self, path, data=None, **options):
        return super().put(path, self._record(path, data, options), **options)

    def delete(self, path, data=None, **options):
        return super().delete(path, self._record(path, data, options), **options)


def reviewed(client, section_id, values=None):
    path = f'/api/management/curricula/{section_id}/'
    state = client.get(path).data
    result = {'digest': state['schedule_digest'], **(values or {})}
    if type(result.get('room')) is int and 'room_name' not in result:
        name = Room.objects.filter(pk=result['room']).values_list('name', flat=True).first()
        if name:
            result['room_name'] = name
    selection = result.get('selection', result)
    ids = selection.get('subject_ids', [selection.get('subject')])
    if isinstance(ids, list) and ids and all(type(pk) is int for pk in ids):
        new = set(ids) - {s['subject'] for s in state['curriculum_subjects']}
        selection.setdefault('review', selection_values(Subject.objects.filter(pk__in=new), SchedulingSettings.load()))
    return result


def publish_reviewed(client, section_id):
    version = reviewed(client, section_id)['digest']
    return client.post(f'/api/management/curricula/{section_id}/publish/', HTTP_IF_MATCH=f'"{version}"')
