import os
import logging

logger = logging.getLogger(__name__)

TWILIO_ACCOUNT_SID = os.getenv("TWILIO_ACCOUNT_SID", "")
TWILIO_AUTH_TOKEN = os.getenv("TWILIO_AUTH_TOKEN", "")
TWILIO_FROM_NUMBER = os.getenv("TWILIO_FROM_NUMBER", "").strip().replace(" ", "")

def send_sms_otp(phone_number: str, otp_code: str) -> bool:
    """
    Sends an OTP code via SMS using Twilio.
    If Twilio is not configured, prints the OTP to the console.
    """
    # Normalize Vietnamese phone number format (e.g. 0987654321 -> +84987654321)
    recipient = phone_number.strip()
    if recipient.startswith("0"):
        recipient = "+84" + recipient[1:]
    elif not recipient.startswith("+"):
        recipient = "+" + recipient

    message_body = f"[Lumina Sign] Your verification code is: {otp_code}. It is valid for 5 minutes."

    if not TWILIO_ACCOUNT_SID or not TWILIO_AUTH_TOKEN or not TWILIO_FROM_NUMBER:
        print("\n" + "=" * 50)
        print(" [MOCK SMS OTP SENDER]")
        print(f" To: {recipient}")
        print(f" Body: {message_body}")
        print("=" * 50 + "\n")
        return True

    try:
        from twilio.rest import Client
        client = Client(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)
        message = client.messages.create(
            body=message_body,
            from_=TWILIO_FROM_NUMBER,
            to=recipient
        )
        logger.info(f"SMS OTP sent via Twilio to {recipient}. Message SID: {message.sid}")
        return True
    except ImportError:
        logger.warning("Twilio package not installed. Printing OTP to console.")
        print("\n" + "=" * 50)
        print(" [MOCK SMS OTP SENDER (Twilio not installed)]")
        print(f" To: {recipient}")
        print(f" Body: {message_body}")
        print("=" * 50 + "\n")
        return True
    except Exception as e:
        logger.error(f"Failed to send SMS via Twilio to {recipient}: {e}")
        print("\n" + "=" * 50)
        print(" [FALLBACK SMS OTP SENDER]")
        print(f" To: {recipient}")
        print(f" Body: {message_body}")
        print(f" Error was: {e}")
        print("=" * 50 + "\n")
        return True
