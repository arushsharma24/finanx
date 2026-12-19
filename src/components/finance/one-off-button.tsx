import { setOneOff } from "@/app/transactions/pattern-actions";
import { Button } from "@/components/ui/button";

export function OneOffButton({ id, marked }: { id: string; marked?: boolean }) {
  return (
    <form action={setOneOff}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="oneOff" value={marked ? "0" : "1"} />
      <Button type="submit" variant="outline" size="sm">{marked ? "Unmark one-off" : "Mark one-off"}</Button>
    </form>
  );
}
