// Cloudinary configuration and upload utilities

const CLOUDINARY_CLOUD_NAME = "dexo5rpxb"
const CLOUDINARY_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`

export interface CloudinaryUploadOptions {
  preset: "store_logo" | "store_products"
  folder: string
  storeId?: string
  productId?: string
}

export interface CloudinaryUploadResult {
  secure_url: string
  public_id: string
  width: number
  height: number
  format: string
}

// Shrinks big phone photos (max 1600px, JPEG) before upload: avoids size-limit errors and is much
// faster on mobile data. Falls back to the original file if anything goes wrong.
async function shrinkImage(file: File): Promise<File | Blob> {
  try {
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || file.type === "image/gif") return file
    const bitmapUrl = URL.createObjectURL(file)
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error("decode"))
      i.src = bitmapUrl
    })
    URL.revokeObjectURL(bitmapUrl)
    const max = 1600
    const scale = Math.min(1, max / Math.max(img.width, img.height))
    if (scale === 1 && file.size < 1_500_000) return file
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  }
}

async function postToCloudinary(
  file: File | Blob,
  fileName: string,
  options: CloudinaryUploadOptions,
  simple: boolean,
): Promise<Response> {
  const formData = new FormData()
  formData.append("file", file, fileName)
  formData.append("upload_preset", options.preset)
  if (!simple) {
    formData.append("folder", options.folder)
    const context: string[] = []
    if (options.storeId) context.push(`storeId=${options.storeId}`)
    if (options.productId) context.push(`productId=${options.productId}`)
    if (context.length) formData.append("context", context.join("|"))
  }
  return fetch(CLOUDINARY_UPLOAD_URL, { method: "POST", body: formData })
}

export async function uploadToCloudinary(
  file: File,
  options: CloudinaryUploadOptions
): Promise<CloudinaryUploadResult> {
  const prepared = await shrinkImage(file)
  const name = file.name || "upload.jpg"

  // First try with folder + context; if Cloudinary refuses those for this preset, retry with
  // only the preset so a stricter preset still works.
  let response = await postToCloudinary(prepared, name, options, false)
  if (!response.ok) {
    const firstError = await response.clone().json().catch(() => ({}))
    console.warn("Cloudinary upload failed, retrying with preset only:", firstError?.error?.message)
    response = await postToCloudinary(prepared, name, options, true)
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error?.message || `Cloudinary upload failed (${response.status})`)
  }

  const data = await response.json()

  return {
    secure_url: data.secure_url,
    public_id: data.public_id,
    width: data.width,
    height: data.height,
    format: data.format,
  }
}

export async function uploadStoreLogo(
  file: File,
  storeId: string
): Promise<string> {
  const result = await uploadToCloudinary(file, {
    preset: "store_logo",
    folder: "store-images/logos",
    storeId,
  })
  return result.secure_url
}

export async function uploadProductImage(
  file: File,
  storeId: string,
  productId: string
): Promise<string> {
  const result = await uploadToCloudinary(file, {
    preset: "store_products",
    folder: `stores/${storeId}/products/${productId}`,
    storeId,
    productId,
  })
  return result.secure_url
}
