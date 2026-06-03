import os
import base64
import uuid
from app.core.config import settings

try:
    import cloudinary
    import cloudinary.uploader
except ModuleNotFoundError:
    cloudinary = None
    cloudinary_uploader = None
else:
    cloudinary_uploader = cloudinary.uploader

# Configure Cloudinary if settings are provided
has_cloudinary = bool(
    settings.CLOUDINARY_CLOUD_NAME and 
    settings.CLOUDINARY_API_KEY and 
    settings.CLOUDINARY_API_SECRET
)

if has_cloudinary and cloudinary is not None:
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True
    )
    print("[CLOUDINARY] Cloudinary initialized successfully.")
elif has_cloudinary:
    print("[CLOUDINARY] Cloudinary package is not installed. Using local fallback.")
else:
    print("[CLOUDINARY] Cloudinary credentials not fully configured. Using local fallback.")

def upload_video_base64(base64_str: str) -> str:
    """
    Uploads a base64 encoded video (either raw base64 or Data URI format).
    Returns the public URL of the uploaded video.
    """
    # Clean the base64 string if it contains the Data URI prefix
    if "," in base64_str:
        base64_data = base64_str.split(",")[1]
    else:
        base64_data = base64_str

    if has_cloudinary and cloudinary_uploader is not None:
        try:
            print("[CLOUDINARY] Uploading video to Cloudinary...")
            # We prefix the data string to specify type to Cloudinary
            data_uri = f"data:video/mp4;base64,{base64_data}"
            upload_result = cloudinary_uploader.upload(
                data_uri,
                resource_type="video",
                folder="sign_language_history"
            )
            url = upload_result.get("secure_url") or upload_result.get("url")
            print(f"[CLOUDINARY] Upload successful: {url}")
            return url
        except Exception as e:
            print(f"[CLOUDINARY] Upload failed with error: {e}. Falling back to local storage.")
            # Fallback to local storage on error
    elif has_cloudinary:
        print("[CLOUDINARY] Cloudinary package is not available. Falling back to local storage.")

    # Local storage fallback
    try:
        # Get base backend directory
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        archive_dir = os.path.join(base_dir, "archive", "videos")
        os.makedirs(archive_dir, exist_ok=True)

        filename = f"rec_{uuid.uuid4().hex}.mp4"
        file_path = os.path.join(archive_dir, filename)

        print(f"[LOCAL STORAGE] Saving video to {file_path}...")
        with open(file_path, "wb") as fh:
            fh.write(base64.b64decode(base64_data))
        
        # Return local static URL
        local_url = f"/static/videos/{filename}"
        print(f"[LOCAL STORAGE] Saved successfully: {local_url}")
        return local_url
    except Exception as local_err:
        print(f"[LOCAL STORAGE] Saving local file failed: {local_err}")
        return ""
