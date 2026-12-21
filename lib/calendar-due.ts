// Due dates for the Calendar (pure): documents running out, car dates, check-ups and pet vaccines, each on the
// next date it's due. Bills already show under Bills & pay. Owner-only data; nothing here is sent anywhere.
import type { Car } from "./car";
import { checkupList, type Checkup } from "./checkups";
import { kindOf, type Doc } from "./documents";
import type { Provider, Visit } from "./health";
import { petEmoji, type Pet } from "./hank";
import { shotDue, type PetShot } from "./pet-shots";

export type DueRow = { id: string; day: string; title: string; href: string };

export type DueSources = {
  docs?: Pick<Doc, "id" | "kind" | "title" | "expires_on">[];
  cars?: Pick<Car, "id" | "name" | "active" | "registration_due" | "inspection_due" | "insurance_renews">[];
  providers?: Provider[];
  visits?: Visit[];
  checkups?: Checkup[];
  petShots?: PetShot[];
  pets?: Pet[];
};

/** Everything due in [from, to]. Check-ups that are already booked are left out: the visit is on the calendar. */
export function dueRows(src: DueSources, from: string, to: string, today: string): DueRow[] {
  const out: DueRow[] = [];
  const put = (id: string, day: string | null | undefined, title: string, href: string) => {
    if (day && day >= from && day <= to) out.push({ id, day, title, href });
  };
  for (const d of src.docs ?? []) put(`doc:${d.id}`, d.expires_on, `${kindOf(d.kind).emoji} ${d.title}: ${kindOf(d.kind).expiresLabel.toLowerCase()}`, "/documents");
  for (const c of src.cars ?? []) {
    if (!c.active) continue;
    put(`car:${c.id}:reg`, c.registration_due, `🚗 ${c.name}: registration`, "/car");
    put(`car:${c.id}:insp`, c.inspection_due, `🚗 ${c.name}: inspection`, "/car");
    put(`car:${c.id}:ins`, c.insurance_renews, `🚗 ${c.name}: insurance renews`, "/car");
  }
  for (const i of checkupList(src.providers ?? [], src.visits ?? [], src.checkups ?? [], today)) {
    if (i.state === "booked" || i.state === "never") continue;
    put(`chk:${i.key}`, i.day, `${i.emoji} ${i.name}${i.provider ? " checkup" : ""} due`, "/health");
  }
  for (const s of src.petShots ?? []) {
    const pet = (src.pets ?? []).find((p) => p.id === s.pet_id);
    put(`pet:${s.id}`, shotDue(s), `${petEmoji(pet)} ${pet?.name ?? "Pet"}: ${s.name} due`, `/pets?pet=${s.pet_id}`);
  }
  return out;
}
