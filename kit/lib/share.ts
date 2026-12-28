/** The phone's own share sheet, or the clipboard where there is none. */
export async function shareText(text: string, toast: (msg: string) => void) {
  if (navigator.share) {
    try {
      return await navigator.share({ text })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    toast('Copied')
  } catch {
    toast("Couldn't copy that")
  }
}
