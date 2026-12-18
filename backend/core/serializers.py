from rest_framework import serializers

from .models import ClassType, Curriculum, Room, SchoolYear, Semester, Subject, Teacher


class SchoolYearSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchoolYear
        fields = ['id', 'name']


class SemesterSerializer(serializers.ModelSerializer):
    class Meta:
        model = Semester
        fields = ['id', 'school_year', 'term']


class ClassTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClassType
        fields = ['id', 'name', 'starts_at', 'ends_at']


class TeacherSerializer(serializers.ModelSerializer):
    class Meta:
        model = Teacher
        fields = ['id', 'first_name', 'middle_initial', 'last_name', 'is_active']


class RoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ['id', 'name', 'is_active']


class SubjectSerializer(serializers.ModelSerializer):
    total_units = serializers.IntegerField(read_only=True)
    hours_per_week = serializers.IntegerField(read_only=True)

    class Meta:
        model = Subject
        fields = ['id', 'code', 'title', 'lec_units', 'lab_units', 'total_units', 'hours_per_week', 'is_active']


class PublicCurriculumSerializer(serializers.ModelSerializer):
    class Meta:
        model = Curriculum
        fields = ['id', 'name', 'major', 'student_count', 'assignment', 'status', 'class_type', 'semester']
