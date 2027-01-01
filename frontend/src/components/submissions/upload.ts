import { ApiError, toError } from "@/lib/api";
import type { ReceiptCredentials } from "@/lib/submissions";

export function sendSubmission(data: FormData, progress: (value: number) => void) {
  return new Promise<ReceiptCredentials>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/submissions");
    xhr.responseType = "json";
    xhr.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable) progress(Math.floor(loaded / total * 100));
    };
    xhr.onload = () => {
      if (xhr.status === 201 && xhr.response?.data) resolve(xhr.response.data);
      else reject(toError(xhr.status, xhr.response));
    };
    xhr.onerror = () => reject(new ApiError("Upload stopped. Please check your internet and try again.", 0));
    xhr.send(data);
  });
}
