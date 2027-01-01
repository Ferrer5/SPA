from django.db import migrations, models
from django.db.models import Exists, OuterRef

from core.publication import publication_values_v1


def freeze_existing(apps, schema_editor):
    db = schema_editor.connection.alias
    sections = apps.get_model('core', 'Curriculum').objects.using(db)
    settings = apps.get_model('core', 'SchoolSettings')
    school = settings.objects.using(db).filter(pk=1).first() or settings()
    signed = apps.get_model('core', 'SignatorySnapshot').objects.using(db).filter(
        curriculum_id=OuterRef('pk'), asset_id__isnull=False, authorized_by_id__isnull=False)
    published = sections.filter(status='Published').annotate(signed=Exists(signed)).select_related(
        'program', 'class_type').prefetch_related(
            'class_type__break_periods', 'curriculum_subjects__meetings__room')
    for section in published.iterator(chunk_size=50):
        # Existing authorized documents continue to verify against the original layout.
        meetings = (m for item in section.curriculum_subjects.all() for m in item.meetings.all())
        context = publication_values_v1(section, school, meetings, section.class_type.break_periods.all(),
                                        signed=section.signed)
        sections.filter(pk=section.pk).update(published_context=context)


class Migration(migrations.Migration):
    dependencies = [('core', '0017_teacher_catalog')]
    operations = [
        migrations.AddField(model_name='curriculum', name='published_context',
                            field=models.JSONField(blank=True, default=dict, editable=False)),
        migrations.RunPython(freeze_existing, migrations.RunPython.noop, atomic=True),
    ]
