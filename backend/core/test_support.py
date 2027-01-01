"""Fetch the same reviewed version that a director sees before a test write."""


def reviewed(client, section_id, values=None):
    path = f'/api/management/curricula/{section_id}/'
    return {'digest': client.get(path).data['schedule_digest'], **(values or {})}


def publish_reviewed(client, section_id):
    version = reviewed(client, section_id)['digest']
    return client.post(f'/api/management/curricula/{section_id}/publish/', HTTP_IF_MATCH=f'"{version}"')
