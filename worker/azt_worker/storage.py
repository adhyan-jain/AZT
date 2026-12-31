"""The few object storage calls the worker makes."""

import json

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from .config import Settings


class Storage:
    def __init__(self, settings: Settings):
        self.bucket = settings.bucket
        self.client = boto3.client(
            "s3", endpoint_url=settings.s3_endpoint, region_name=settings.region,
            aws_access_key_id=settings.access_key, aws_secret_access_key=settings.secret_key,
            config=Config(
                s3={"addressing_style": "path"}, proxies={},
                connect_timeout=10, read_timeout=60, retries={"max_attempts": 2, "mode": "standard"},
                request_checksum_calculation="when_required", response_checksum_validation="when_required",
            ),
        )

    def download(self, key: str, path: str) -> None:
        self.client.download_file(self.bucket, key, path)

    def upload_jpeg(self, key: str, path: str) -> None:
        self.client.upload_file(path, self.bucket, key, ExtraArgs={"ContentType": "image/jpeg"})

    def upload_pdf(self, key: str, path: str) -> None:
        self.client.upload_file(path, self.bucket, key, ExtraArgs={"ContentType": "application/pdf"})

    def put_json(self, key: str, value) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, ContentType="application/json",
                               Body=json.dumps(value, ensure_ascii=False).encode())

    def get_json(self, key: str):
        return json.loads(self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read())

    def json_if_present(self, key: str):
        try:
            return self.get_json(key)
        except ClientError as error:
            if error.response["Error"]["Code"] not in ("NoSuchKey", "404"):
                raise
            return None
