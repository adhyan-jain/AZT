// Injectable clock: tests replace `clock.now`.
export const clock = { now: (): Date => new Date() };
