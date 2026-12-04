import smtplib
import ssl
from email.message import EmailMessage

from src.core.config import settings


class MaintenanceEmailError(RuntimeError):
    pass


def send_maintenance_email(
    bmp_name: str,
    bmp_number: str,
    inspection_date: str,
    maintenance_issue: str,
    pdf_bytes: bytes,
    pdf_filename: str,
) -> None:
    required_settings = {
        "SMTP_HOST": settings.SMTP_HOST,
        "SMTP_USERNAME": settings.SMTP_USERNAME,
        "SMTP_PASSWORD": settings.SMTP_PASSWORD,
        "SMTP_FROM": settings.SMTP_FROM,
        "MAINTENANCE_EMAIL_TO": settings.MAINTENANCE_EMAIL_TO,
    }
    missing_settings = [
        name for name, value in required_settings.items() if not value.strip()
    ]
    if missing_settings:
        raise MaintenanceEmailError(
            f"Missing email configuration: {', '.join(missing_settings)}."
        )

    message = EmailMessage()
    message["Subject"] = "Stormwater BMP maintenance required"
    message["From"] = settings.SMTP_FROM
    message["To"] = settings.MAINTENANCE_EMAIL_TO
    message.set_content(
        "A stormwater site inspection was submitted with maintenance required.\n\n"
        f"BMP name: {bmp_name}\n"
        f"BMP number: {bmp_number or 'Unknown'}\n"
        f"Inspection date: {inspection_date}\n"
        f"Maintenance issue: {maintenance_issue}\n"
    )
    message.add_attachment(
        pdf_bytes,
        maintype="application",
        subtype="pdf",
        filename=pdf_filename,
    )

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=5) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise MaintenanceEmailError("SMTP delivery failed.") from error
