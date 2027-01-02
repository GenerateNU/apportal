import { useMutation } from '@tanstack/react-query'
import { createScriptImageUpload } from '@/generated/interview-script/interview-script'
import { uploadFileToSignedUrl } from './uploads'

export const SCRIPT_IMAGE_TYPES = 'image/png,image/jpeg,image/gif,image/webp'

export function imageMarkdown(filename: string, url: string) {
  const alt = filename.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '')
  return `![${alt}](${url})`
}

// Uploads an image for an interview script and resolves to the Markdown that shows it.
export function useUploadScriptImage(cycleId: string) {
  return useMutation({
    mutationFn: async (file: File) => {
      const { upload_url, url } = await createScriptImageUpload(cycleId, {
        filename: file.name,
      })
      await uploadFileToSignedUrl(upload_url, file)
      return imageMarkdown(file.name, url)
    },
  })
}
