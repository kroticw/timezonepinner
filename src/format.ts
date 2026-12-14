// The build emits a self-contained, inspectable formatter per zone.
export function installFormatting(zone: string) {
  function withZone(args: unknown[]) {
    const [locales, options] = args
    if (options === null) return args
    const base = Object(options)
    // Keep non-enumerable and inherited Intl options. Never mutate the caller's object.
    const scoped = Object.create(base)
    Object.defineProperty(scoped, 'timeZone', {
      get() {
        const requested = base.timeZone
        return requested === undefined ? zone : requested
      }
    })
    return [locales, scoped]
  }

  Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
    apply: (original, receiver, args) => Reflect.apply(original, receiver, withZone(args)),
    construct: (original, args, newTarget) => Reflect.construct(original, withZone(args), newTarget)
  })
  for (const key of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'] as const) {
    Date.prototype[key] = new Proxy(Date.prototype[key], {
      apply: (original, receiver, args) => Reflect.apply(original, receiver, withZone(args))
    })
  }
}
