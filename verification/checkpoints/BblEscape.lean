import Std

namespace BblEscape
abbrev Text := List UInt16

def special (key : Bool) (c : UInt16) : Bool :=
  c == 35 || c == 37 || (!key && c == 38)

def needsEscape (key : Bool) (run : Nat) (c : UInt16) : Bool :=
  special key c && run % 2 == 0

/-- Reference: retain a complete backslash run until its following code unit. -/
def grouped (key : Bool) (run : Nat) : Text → Text
  | [] => List.replicate run 92
  | c :: rest =>
    if c == 92 then grouped key (run + 1) rest
    else List.replicate run 92 ++
      (if needsEscape key run c then [92, c] else [c]) ++ grouped key 0 rest

/-- Emit source backslashes immediately; insert one only at an unescaped special. -/
def forward (key : Bool) (run : Nat) : Text → Text
  | [] => []
  | c :: rest =>
    if c == 92 then c :: forward key (run + 1) rest
    else (if needsEscape key run c then [92, c] else [c]) ++ forward key 0 rest

theorem grouped_forward (key : Bool) (run : Nat) (input : Text) :
    grouped key run input = List.replicate run 92 ++ forward key run input := by
  induction input generalizing run with
  | nil => simp [grouped, forward]
  | cons c rest ih =>
    by_cases slash : c = 92
    · subst c
      simp only [grouped, forward, BEq.rfl, if_true]
      rw [ih]
      simp only [List.replicate_succ', List.append_assoc, List.singleton_append]
    · have different : (c == 92) = false := by simp [slash]
      simp only [grouped, forward, different, Bool.false_eq_true, if_false]
      rw [ih 0]
      simp [List.append_assoc]

theorem escape_equivalent (key : Bool) (input : Text) :
    grouped key 0 input = forward key 0 input := by
  simpa using grouped_forward key 0 input

/-- Parity probes at each special position: its backslash run plus the terminating
    boundary/non-backslash check. Source traversal is a separate linear scan. -/
def inspected (run : Nat) : Text → Nat
  | [] => 0
  | c :: rest =>
    if c == 92 then inspected (run + 1) rest
    else if special false c then run + 1 + inspected 0 rest
    else inspected 0 rest

theorem inspected_bound (run : Nat) (input : Text) :
    inspected run input ≤ run + input.length := by
  induction input generalizing run with
  | nil => simp [inspected]
  | cons c rest ih =>
    simp only [inspected, List.length_cons]
    split
    · have bound := ih (run + 1)
      omega
    · split
      · have bound := ih 0
        omega
      · have bound := ih 0
        omega

theorem backward_work_linear (input : Text) : inspected 0 input ≤ input.length := by
  simpa using inspected_bound 0 input

#print axioms grouped_forward
#print axioms escape_equivalent
#print axioms inspected_bound
#print axioms backward_work_linear
end BblEscape
