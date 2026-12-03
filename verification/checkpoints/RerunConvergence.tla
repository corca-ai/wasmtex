-------------------------- MODULE RerunConvergence --------------------------
EXTENDS RerunPolicy, TLC
CONSTANTS Exact, IncludeAux, MaxReruns
VARIABLES count, last, current, status
vars == <<count, last, current, status>>
Init == /\ count = 0 /\ last = NoState /\ current = NoState
        /\ status = "running"
\* One decide() call. The environment supplies an arbitrary next state, log
\* rerun request, and auxiliaryChanged flag; this does not model TeX semantics.
Decide(source, requested, changed) ==
    LET result == DecideResult(MaxReruns, Exact, IncludeAux,
                               [count |-> count, last |-> last], source, requested, changed)
    IN /\ status = "running"
       /\ current' = source
       /\ status' = result.decision
       /\ count' = result.after.count
       /\ last' = result.after.last
Next == \E source \in Sources \cup {Unknown}, requested \in BOOLEAN, changed \in BOOLEAN :
          Decide(source, requested, changed)
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK == /\ count \in 0..MaxReruns /\ last \in Sources \cup {NoState}
          /\ current \in Sources \cup {NoState, Unknown}
          /\ status \in {"running", "converged", "limit", "no-progress"}
NoFalseNoProgress == status # "no-progress" \/ current = last
Terminates == <>(status # "running")
=============================================================================
