import HeapPrefix

namespace CheckpointScan

open HeapPrefix

/-- The four loads in one 64-byte WAT iteration, interpreted as bit patterns. -/
def occupied (x : Block) : Bool :=
  decide (((x.a ||| x.b) ||| (x.c ||| x.d)) ≠ 0#128)

theorem occupied_exact (x : Block) : occupied x = true ↔ x ≠ zero := by
  simp only [occupied, decide_eq_true_eq, ne_eq, simd_zero]

/-- Every active 64-byte iteration fits within a page-aligned extent. -/
theorem loads_in_bounds (pos stop : Nat) (posAligned : pos % 64 = 0)
    (stopAligned : stop % 4096 = 0) (active : pos < stop) : pos + 64 ≤ stop := by
  omega

/-- The four 16-byte loads, including the last one, stay below the sentinel. -/
theorem lane_load_in_bounds (pos stop lane : Nat) (posAligned : pos % 64 = 0)
    (stopAligned : stop % 4096 = 0) (active : pos < stop) (laneBound : lane < 4) :
    pos + lane * 16 + 16 ≤ stop := by
  have blockBound := loads_in_bounds pos stop posAligned stopAligned active
  omega

/-- The controller's below-2-GiB guard also makes every step a nonwrapping
32-bit address, including the iteration which reaches the length sentinel. -/
theorem step_address (pos stop : Nat) (posAligned : pos % 64 = 0)
    (stopAligned : stop % 4096 = 0) (active : pos < stop) (limit : stop < 2 ^ 31) :
    pos + 64 < 2 ^ 31 ∧ (pos + 64) % 64 = 0 := by
  have blockBound := loads_in_bounds pos stop posAligned stopAligned active
  omega

/-- The natural distance to the sentinel strictly decreases on every step. -/
theorem step_decreases (pos stop : Nat) (active : pos < stop) :
    stop - (pos + 64) < stop - pos := by
  omega

/-- The WAT page mask discards exactly the lower twelve address bits. -/
theorem page_mask (pos : BitVec 32) :
    pos &&& 0xfffff000#32 = (pos >>> 12) <<< 12 := by
  exact (BitVec.shiftLeft_ushiftRight (x := pos) (n := 12)).symm

/-- Searching the flat block sequence and rounding down selects the same first
page as testing each page separately. The length sentinel also rounds to the
number of pages, including the all-zero and empty cases. This applies to every
page-aligned suffix used by the controller, not just the first search. -/
theorem first_page {α : Type} (p : α → Bool) (width : Nat) (positive : 0 < width)
    (pages : List (List α)) (aligned : ∀ page ∈ pages, page.length = width) :
    pages.flatten.findIdx p / width =
      pages.findIdx (fun page => decide (page.findIdx p < page.length)) := by
  induction pages with
  | nil => simp
  | cons page pages ih =>
    have size : page.length = width := aligned page (by simp)
    have rest : ∀ q ∈ pages, q.length = width := by
      intro q hq
      exact aligned q (by simp [hq])
    rw [List.flatten_cons, List.findIdx_append, List.findIdx_cons]
    by_cases h : page.findIdx p < page.length
    · have bound : page.findIdx p < width := by simpa [size] using h
      simp [h, Nat.div_eq_of_lt bound]
    · simp only [h, if_false, decide_false, cond_false]
      rw [size, Nat.add_div_right _ positive, ih rest]

/-- The actual page stride is 64 scanner blocks, each consisting of 64 bytes. -/
theorem checkpoint_page (pages : List (List Block))
    (aligned : ∀ page ∈ pages, page.length = 64) :
    pages.flatten.findIdx occupied / 64 =
      pages.findIdx (fun page => decide (page.findIdx occupied < page.length)) :=
  first_page occupied 64 (by decide) pages aligned

theorem page_present (page : List Block) :
    decide (page.findIdx occupied < page.length) =
      page.any (fun block => decide (block ≠ zero)) := by
  apply Bool.eq_iff_iff.mpr
  simp only [decide_eq_true_eq, List.findIdx_lt_length, List.any_eq_true, occupied_exact]

/-- Every page retained by the scalar reference is retained in the same order.
The first-page theorem above connects the flat scanner's address to this filter. -/
theorem selection_exact (pages : List (List Block)) :
    pages.filter (fun page => decide (page.findIdx occupied < page.length)) =
      pages.filter (fun page => page.any (fun block => decide (block ≠ zero))) := by
  have same : (fun page : List Block => decide (page.findIdx occupied < page.length)) =
      (fun page => page.any (fun block => decide (block ≠ zero))) := by
    funext page
    exact page_present page
  rw [same]

/-- Reset leaves an already-zero page untouched, otherwise it writes zeros. -/
def clearPage (page : List Block) : List Block :=
  if page.any occupied then List.replicate page.length zero else page

theorem clear_page_exact (page : List Block) :
    clearPage page = List.replicate page.length zero := by
  unfold clearPage
  split
  · rfl
  · rename_i h
    apply List.eq_replicate_iff.mpr
    refine ⟨rfl, ?_⟩
    intro block member
    have allZero := List.any_eq_false.mp (Bool.eq_false_iff.mpr h) block member
    apply Decidable.byContradiction
    intro different
    exact allZero ((occupied_exact block).mpr different)

/-- Pagewise omission changes neither the reset bytes nor a retained prefix. -/
theorem clear_suffix_exact (head : List Block) (pages : List (List Block)) :
    head ++ (pages.map clearPage).flatten =
      head ++ (pages.map (fun page => List.replicate page.length zero)).flatten := by
  have same : clearPage = (fun page => List.replicate page.length zero) :=
    funext clear_page_exact
  rw [same]

#print axioms loads_in_bounds
#print axioms lane_load_in_bounds
#print axioms step_address
#print axioms step_decreases
#print axioms page_mask
#print axioms occupied_exact
#print axioms first_page
#print axioms checkpoint_page
#print axioms page_present
#print axioms selection_exact
#print axioms clear_page_exact
#print axioms clear_suffix_exact
end CheckpointScan
