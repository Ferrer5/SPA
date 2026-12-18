from django.urls import path

from . import views

urlpatterns = [
    path('csrf/', views.csrf_view, name='csrf'),
    path('management/auth/login/', views.login_view, name='management-login'),
    path('management/auth/logout/', views.logout_view, name='management-logout'),
    path('management/status/', views.management_status, name='management-status'),
    path('management/school-years/', views.school_year_list_create, name='school-year-list-create'),
    path('management/semesters/', views.semester_list_create, name='semester-list-create'),
    path('public/curricula/', views.public_curriculum_list, name='public-curriculum-list'),
    path('public/teachers/', views.public_teacher_list, name='public-teacher-list'),
]
