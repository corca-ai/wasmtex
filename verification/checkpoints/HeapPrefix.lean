import Std

namespace HeapPrefix

/-- Four 128-bit loads make one 64-byte scanner block. -/
structure Block where
  a : BitVec 128
  b : BitVec 128
  c : BitVec 128
  d : BitVec 128
  deriving DecidableEq

def zero : Block := ⟨0#128, 0#128, 0#128, 0#128⟩

theorem simd_zero (x : Block) :
    ((x.a ||| x.b) ||| (x.c ||| x.d)) = 0#128 ↔ x = zero := by
  cases x
  simp only [BitVec.or_eq_zero_iff, zero, Block.mk.injEq, and_assoc]

/- The scanner visits memory blocks from the end towards the beginning.
   These structurally recursive functions model its stop/continue decision. -/
def kept : List Block → List Block
  | [] => []
  | x :: xs => if x = zero then kept xs else x :: xs

def omitted : List Block → Nat
  | [] => 0
  | x :: xs => if x = zero then omitted xs + 1 else 0

theorem decomposition (xs : List Block) :
    List.replicate (omitted xs) zero ++ kept xs = xs := by
  induction xs with
  | nil => simp [kept, omitted]
  | cons x xs ih =>
    by_cases h : x = zero
    · subst x
      simpa [kept, omitted, List.replicate_succ] using congrArg (zero :: ·) ih
    · simp [kept, omitted, h]

theorem bounded (xs : List Block) : omitted xs + (kept xs).length = xs.length := by
  have h := congrArg List.length (decomposition xs)
  simpa using h

/-- Reconstructing the omitted suffix with zeros preserves every memory block. -/
theorem restore (xs : List Block) :
    (kept xs.reverse).reverse ++ List.replicate (omitted xs.reverse) zero = xs := by
  have h := congrArg List.reverse (decomposition xs.reverse)
  simpa using h

/-- The auxiliary controllers also clear any memory grown after capture. -/
theorem restore_grown (xs : List Block) (grown : Nat) :
    ((kept xs.reverse).reverse ++ List.replicate (omitted xs.reverse) zero) ++
      List.replicate grown zero = xs ++ List.replicate grown zero := by
  rw [restore]

#print axioms simd_zero
#print axioms decomposition
#print axioms bounded
#print axioms restore
#print axioms restore_grown
end HeapPrefix
