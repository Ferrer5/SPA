from django.db import migrations, models


def backfill_subcodes(apps, schema_editor):
    subject = apps.get_model('core', 'Subject')
    subject.objects.using(schema_editor.connection.alias).update(subcode=models.F('code'))


class Migration(migrations.Migration):
    dependencies = [('core', '0010_director_actions')]
    operations = [
        migrations.AddField(
            model_name='subject',
            name='subcode',
            field=models.CharField(max_length=50, editable=False, default=''),
            preserve_default=False,
        ),
        migrations.RunPython(backfill_subcodes, migrations.RunPython.noop),
    ]
