import Std

/- The controller reads Int32Array elements as 32-bit words. Bitwise OR and
   XOR have these same bit-vector semantics even for negative JS integers.
   Loop coverage and allocation/sharing are checked against a scalar oracle
   in worker-checkpoint-memory.test.ts; they are not proved by these lemmas. -/
namespace WordBatch
abbrev W := BitVec 32
theorem zero_batch (a b c d e f g h : W) :
    (a ||| b ||| c ||| d ||| e ||| f ||| g ||| h) = 0#32 ↔
      a = 0#32 ∧ b = 0#32 ∧ c = 0#32 ∧ d = 0#32 ∧ e = 0#32 ∧ f = 0#32 ∧ g = 0#32 ∧ h = 0#32 := by
  simp only [BitVec.or_eq_zero_iff, and_assoc]
theorem equal_batch (a b c d e f g h p q r s t u v w : W) :
    ((a ^^^ p) ||| (b ^^^ q) ||| (c ^^^ r) ||| (d ^^^ s) |||
      (e ^^^ t) ||| (f ^^^ u) ||| (g ^^^ v) ||| (h ^^^ w)) = 0#32 ↔
      a = p ∧ b = q ∧ c = r ∧ d = s ∧ e = t ∧ f = u ∧ g = v ∧ h = w := by
  simp only [BitVec.or_eq_zero_iff, BitVec.xor_eq_zero_iff, and_assoc]
#print axioms zero_batch
#print axioms equal_batch
end WordBatch
