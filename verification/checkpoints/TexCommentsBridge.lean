import TexComments
import Lean
open TexComments

def texts : Nat → List Text
  | 0 => [[]]
  | n + 1 => [] :: ([10, 13, 37, 92, 65, 0x2028, 0x2029, 0xD800, 0xDC00] : List UInt16).flatMap
      (fun c => (texts n).map (c :: ·))

def main : IO Unit := do
  let rows := (texts 4).map fun input => Lean.Json.mkObj [
    ("input", Lean.toJson (input.map UInt16.toNat)),
    ("output", Lean.toJson ((reference (false, false) input).map UInt16.toNat))]
  IO.println (Lean.Json.compress (Lean.toJson rows))
