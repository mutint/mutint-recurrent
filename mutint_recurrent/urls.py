from django.urls import re_path
from mutint_common.guard_registry import costly

from mutint_recurrent import views

# Mounted under ^recurrent/ by apps.py.
urlpatterns = [
    re_path(r'^$', costly(views.recurrent), name='recurrent'),
]
