import BblEscape
import Lean
open BblEscape

def texts : Nat → List Text
  | 0 => [[]]
  | n + 1 => [] :: ([35, 37, 38, 65, 92, 0x2028, 0xD800, 0xDC00] : List UInt16).flatMap
      (fun c => (texts n).map (c :: ·))

def main : IO Unit := do
  let rows := [false, true].flatMap fun key => (texts 4).map fun suffix =>
    let input := (65 : UInt16) :: suffix
    Lean.Json.mkObj [
      ("key", Lean.toJson key),
      ("input", Lean.toJson (input.map UInt16.toNat)),
      ("output", Lean.toJson ((grouped key 0 input).map UInt16.toNat))]
  IO.println (Lean.Json.compress (Lean.toJson rows))
