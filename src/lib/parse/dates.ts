export function asDateOnly(value: any): string | null {
  if (!value) return null
  if (value instanceof Date && !isNaN(value.getTime()))
    return value.toISOString().slice(0,10)

  const d = new Date(String(value))
  if (!isNaN(d.getTime()))
    return d.toISOString().slice(0,10)

  return null
}
