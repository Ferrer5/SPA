"""Fill missing unsigned labels once. Never recalculate an authorized print."""
from django.db import migrations, models, transaction
from django.db.models import Q


def recover_labels(apps, schema_editor):
    alias = schema_editor.connection.alias
    sections = apps.get_model('core', 'Curriculum').objects.using(alias)
    items = apps.get_model('core', 'CurriculumSubject').objects.using(alias)
    signatures = apps.get_model('core', 'SignatorySnapshot').objects.using(alias)
    school = apps.get_model('core', 'SchoolSettings').objects.using(alias)
    signed = signatures.filter(asset_id__isnull=False, authorized_by_id__isnull=False)
    with transaction.atomic(using=alias):
        # A signed document may have used the old implicit school defaults.
        if signed.filter(curriculum__status='Published').exists() and not school.filter(pk=1).exists():
            school.create(pk=1)
        missing = items.filter(Q(copied_subject_code='') | Q(copied_subject_title=''))
        for section in sections.filter(status='Published', pk__in=missing.values('curriculum_id')).iterator():
            context = dict(section.published_context)
            preserve = context.get('signed') or signed.filter(curriculum_id=section.pk).exists()
            labels = []
            for item in missing.filter(curriculum_id=section.pk).select_related('subject').order_by('pk'):
                code = item.copied_subject_code or item.subject.code
                labels.append(code or f'Subject #{item.subject_id}')
                if not preserve:
                    items.filter(pk=item.pk).update(copied_subject_code=code,
                        copied_subject_title=item.copied_subject_title or item.subject.title)
            context['recovered_subjects'] = labels
            sections.filter(pk=section.pk).update(published_context=context)


class Migration(migrations.Migration):
    dependencies = [('core', '0018_published_context')]
    operations = [
        migrations.RunPython(recover_labels, migrations.RunPython.noop),
        migrations.AlterField(model_name='schoolsettings', name='campus_name',
                              field=models.CharField(blank=True, default='', max_length=200)),
        migrations.AlterField(model_name='schoolsettings', name='school_address',
                              field=models.CharField(default='', max_length=200)),
    ]
