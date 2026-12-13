export const getFirebaseSyncErrorMessage = (error) => {
  const details = `${error?.code || ""} ${error?.message || ""}`.toLowerCase();

  if (details.includes("permission_denied") || details.includes("permission denied")) {
    return "Firebase Rules từ chối quyền truy cập. Hãy đăng nhập bằng Firebase Auth và triển khai database.rules.json.";
  }

  if (details.includes("network") || details.includes("disconnected")) {
    return "Không kết nối được Firebase. Kiểm tra internet và Firebase Database URL trong .env.";
  }

  return `Không thể đồng bộ Firebase${error?.message ? `: ${error.message}` : "."}`;
};
