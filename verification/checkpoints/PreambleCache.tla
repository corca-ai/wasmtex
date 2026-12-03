--------------------------- MODULE PreambleCache ---------------------------
EXTENDS Integers, TLC
CONSTANTS Serialize, FencePrepared
VARIABLES kind, phase, captured, generation, clearing, data, index, cleared
vars == <<kind, phase, captured, generation, clearing, data, index, cleared>>

\* One earlier save/load (possibly still preparing dependency hashes), followed
\* by one clear. New work invoked after clear is outside this bounded history.
Init == /\ kind \in {"save", "load", "prepared-save"}
        /\ phase = IF kind = "prepared-save" THEN "preparing" ELSE "writing"
        /\ captured = 0 /\ generation = 0 /\ clearing = "idle"
        /\ data = (kind = "load") /\ index = (kind = "load")
        /\ cleared = FALSE

FinishPrepare ==
    /\ phase = "preparing"
    /\ phase' = IF FencePrepared /\ captured # generation THEN "done" ELSE "writing"
    /\ UNCHANGED <<kind, captured, generation, clearing, data, index, cleared>>

FinishWrite ==
    /\ phase = "writing" /\ phase' = "done"
    /\ data' = IF kind = "load" THEN data ELSE TRUE
    /\ index' = TRUE
    /\ UNCHANGED <<kind, captured, generation, clearing, cleared>>

BeginClear ==
    /\ clearing = "idle" /\ clearing' = "waiting"
    /\ generation' = generation + 1
    /\ UNCHANGED <<kind, phase, captured, data, index, cleared>>

FinishClear ==
    /\ clearing = "waiting"
    /\ (~Serialize \/ phase # "writing")
    /\ clearing' = "done" /\ cleared' = TRUE
    /\ data' = FALSE /\ index' = FALSE
    /\ UNCHANGED <<kind, phase, captured, generation>>

Next == FinishPrepare \/ FinishWrite \/ BeginClear \/ FinishClear
Spec == Init /\ [][Next]_vars
        /\ WF_vars(FinishPrepare) /\ WF_vars(FinishWrite) /\ WF_vars(FinishClear)
TypeOK == /\ kind \in {"save", "load", "prepared-save"}
          /\ phase \in {"preparing", "writing", "done"}
          /\ captured = 0 /\ generation \in 0..1
          /\ clearing \in {"idle", "waiting", "done"}
          /\ data \in BOOLEAN /\ index \in BOOLEAN /\ cleared \in BOOLEAN
ClearIsFinal == cleared => (~data /\ ~index)
Settles == clearing = "waiting" ~> clearing = "done"
=============================================================================
