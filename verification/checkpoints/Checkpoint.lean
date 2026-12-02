import Std

/- JS source strings are sequences of UTF-16 code units, not Unicode scalar values.
   lineStart uses zero-based line numbers; the TS caller uses line = n + 1. -/
namespace Checkpoint
abbrev Text := List UInt16

def lineStart (n : Nat) : Text → Option Nat
  | [] => if n = 0 then some 0 else none
  | x :: xs => match n with
    | 0 => some 0
    | n + 1 => (lineStart (if x = 10 then n else n + 1) xs).map Nat.succ

/-- Nothing after a captured line start can change that line start. -/
theorem replace_suffix (xs tail : Text) (n k : Nat)
    (h : lineStart n xs = some k) :
    lineStart n (xs.take k ++ tail) = some k := by
  induction xs generalizing n k with
  | nil =>
    cases n with
    | zero => simp [lineStart] at h; subst k; cases tail <;> rfl
    | succ n => simp [lineStart] at h
  | cons x xs ih =>
    cases n with
    | zero => simp [lineStart] at h; subst k; cases tail <;> rfl
    | succ n =>
      cases hnext : lineStart (if x = 10 then n else n + 1) xs with
      | none => simp [lineStart, hnext] at h
      | some j =>
        simp only [lineStart, hnext, Option.map_some, Option.some.injEq] at h
        subst k
        simp only [List.take_succ_cons, List.cons_append, lineStart]
        rw [ih _ j hnext]
        rfl

/-- startsWith replaces BOTH the line scan and exact headText comparison. -/
theorem prefix_admission (headText source : Text) (n : Nat)
    (boundary : lineStart n headText = some headText.length) :
    headText.IsPrefix source ↔
      lineStart n source = some headText.length ∧
      headText.length ≤ source.length ∧ source.take headText.length = headText := by
  constructor
  · rintro ⟨tail, rfl⟩
    refine ⟨?_, by simp, by simp⟩
    simpa using replace_suffix headText tail n headText.length boundary
  · rintro ⟨_, _, h⟩
    exact ⟨source.drop headText.length, by
      calc
        headText ++ source.drop headText.length =
            source.take headText.length ++ source.drop headText.length :=
          congrArg (fun t => t ++ source.drop headText.length) h.symm
        _ = source := List.take_append_drop _ _⟩

/-- remember's slice has the boundary property required by prefix_admission. -/
theorem captured_boundary (source : Text) (n k : Nat)
    (h : lineStart n source = some k) (bound : k ≤ source.length) :
    lineStart n (source.take k) = some (source.take k).length := by
  have result := replace_suffix source [] n k h
  simpa [List.length_take, Nat.min_eq_left bound] using result

/-- Exact equality of all observed inputs preserves any pure interpretation of them.
    This makes no claim that the engine recorder observed every possible input. -/
theorem observed_inputs {Path : Type} (paths : List Path)
    (old current : Path → Text) (same : ∀ p ∈ paths, old p = current p) :
    paths.map old = paths.map current := by
  apply List.map_congr_left
  exact same

/-- Invalidating an in-flight generation cannot admit its later completion. -/
theorem invalidated_generation (started current : Nat) (h : started ≤ current) :
    started ≠ current + 1 := by omega

#print axioms prefix_admission
#print axioms captured_boundary
#print axioms observed_inputs
#print axioms invalidated_generation
end Checkpoint
