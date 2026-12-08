"""
อัปเดตเว็บรายงานสถานการณ์โรค (https://dds-situation.pages.dev) วันละ 2 รอบ ผ่าน Airflow

รันหลัง DAG d506_food (ประมาณ 05:05 น.) ทำตาราง d506_food เสร็จแล้ว
    06:30 น.  รอบหลัก
    12:30 น.  รอบเที่ยง (เผื่อ d506_food รอบเช้าเสร็จช้า)

ขั้นตอนทั้งหมดอยู่ใน deploy_now.sh (ดึงข้อมูล -> ตรวจยอด -> build -> อัปโหลด)
ตั้งค่าใน Airflow
    Connection  d506_dashboard               (ใช้ร่วมกับเว็บน้ำท่วม)
    Variable    dds_situation_project_dir    โฟลเดอร์โปรเจกต์บนเซิร์ฟเวอร์
    Variable    dds_situation_web_root       (ไม่บังคับ) ถ้าตั้ง จะคัดลอกขึ้นเว็บเซิร์ฟเวอร์ของหน่วยงานแทน Cloudflare
    Variable    cloudflare_api_token, cloudflare_account_id
"""
from datetime import timedelta

import pendulum
from airflow import DAG, __version__ as AIRFLOW_VERSION

try:                                    # Airflow 3
    from airflow.providers.standard.operators.bash import BashOperator
except ImportError:                     # Airflow 2
    from airflow.operators.bash import BashOperator

_V = tuple(int(x) for x in AIRFLOW_VERSION.split(".")[:2] if x.isdigit())
SCHEDULE_KW = "schedule" if _V >= (2, 4) else "schedule_interval"

with DAG(
    dag_id="dds_situation_update",
    start_date=pendulum.datetime(2026, 10, 1, tz="Asia/Bangkok"),
    catchup=False,
    max_active_runs=1,
    tags=["dds", "cloudflare"],
    default_args={"retries": 1, "retry_delay": timedelta(minutes=15), "priority_weight": 50},
    **{SCHEDULE_KW: "30 6,12 * * *"},
) as dag:
    BashOperator(
        task_id="export_build_deploy",
        bash_command=(
            'cd "{{ var.value.dds_situation_project_dir }}" && '
            'WEB_ROOT="{{ var.value.get("dds_situation_web_root", "") }}" '
            "bash deploy_now.sh "
        ),
        execution_timeout=timedelta(hours=1),
    )
