import Checkpoint
import Lean
open Checkpoint

-- Executable reference vectors; these are tests, not the universal proof itself.
def texts : Nat → List Text
  | 0 => [[]]
  | n + 1 => [] :: ([10, 13, 65, 0xD800, 0xDC00] : List UInt16).flatMap
      (fun x => (texts n).map (x :: ·))

def main : IO Unit := do
  let mut rows : Array Lean.Json := #[]
  for source in texts 3 do
    for n in List.range 5 do
      if let some k := lineStart n source then
        for target in [source, source.take (k - 1), source ++ [66],
            source.take k ++ [66, 10], [66] ++ source, source.reverse] do
          let expected := lineStart n target == some k &&
            target.take k == source.take k
          rows := rows.push (Lean.Json.mkObj [
            ("source", Lean.toJson (source.map UInt16.toNat)),
            ("target", Lean.toJson (target.map UInt16.toNat)),
            ("line", Lean.toJson (n + 1)), ("expected", Lean.toJson expected)])
  IO.println (Lean.Json.compress (Lean.toJson rows))
