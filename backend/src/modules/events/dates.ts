const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

export const eventDate = (date: Date) => localDate.format(date);
export const addDay = (date: string) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
export const localMidnight = (date: Date) => new Date(`${eventDate(date)}T00:00:00+05:30`);

export function ageOnEventDate(birthDate: string, startsAt: Date) {
  const eventDay = eventDate(startsAt);
  const years = Number(eventDay.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return years - Number(eventDay.slice(5) < birthDate.slice(5));
}
