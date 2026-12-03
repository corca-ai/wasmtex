import Std

namespace TexComments
abbrev Text := List UInt16
abbrev State := Bool × Bool -- preceding odd backslash run, inside a comment

def lineEnd (c : UInt16) : Bool := c == 10 || c == 13 || c == 0x2028 || c == 0x2029

def step (state : State) (c : UInt16) : State × Bool :=
  if state.2 then
    if lineEnd c then ((false, false), true) else ((false, true), false)
  else if c == 92 then ((!state.1, false), true)
  else if c == 37 && !state.1 then ((false, true), false)
  else ((false, false), true)

/-- Declarative output: emit kept code units in source order. -/
def reference (state : State) : Text → Text
  | [] => []
  | c :: rest =>
    let next := step state c
    if next.2 then c :: reference next.1 rest else reference next.1 rest

/-- A single forward traversal with an output accumulator. -/
def scan (state : State) (output : Text) : Text → Text
  | [] => output.reverse
  | c :: rest =>
    let next := step state c
    scan next.1 (if next.2 then c :: output else output) rest

theorem scan_reference (state : State) (output input : Text) :
    scan state output input = output.reverse ++ reference state input := by
  induction input generalizing state output with
  | nil => simp [scan, reference]
  | cons c rest ih =>
    simp only [scan, reference]
    split
    · rw [ih]
      simp only [List.reverse_cons, List.append_assoc, List.singleton_append]
    · exact ih _ _

theorem strip_equivalent (input : Text) :
    scan (false, false) [] input = reference (false, false) input := by
  simpa using scan_reference (false, false) [] input

#print axioms scan_reference
#print axioms strip_equivalent
end TexComments
