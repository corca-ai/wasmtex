-------------------------- MODULE RerunConvergence --------------------------
EXTENDS Naturals, TLC
CONSTANTS Exact, IncludeAux, MaxReruns
Sources == [trace : {"Aa", "BB", "CC"}, aux : {"first", "second"}]
NoState == [trace |-> "none", aux |-> "none"]
Unknown == [trace |-> "unknown", aux |-> "unknown"]
VARIABLES count, last, current, status
vars == <<count, last, current, status>>
\* Aa and BB collide under the previous signatureOf implementation.
SameTrace(a, b) == IF Exact THEN a = b
                  ELSE a = b \/ (a \in {"Aa", "BB"} /\ b \in {"Aa", "BB"})
Same(a, b) == SameTrace(a.trace, b.trace) /\ (~IncludeAux \/ a.aux = b.aux)
Init == /\ count = 0 /\ last = NoState /\ current = NoState
        /\ status = "running"
\* One decide() call. The environment supplies an arbitrary next state, log
\* rerun request, and auxiliaryChanged flag; this does not model TeX semantics.
Decide(source, requested, changed) ==
    /\ status = "running"
    /\ current' = source
    /\ IF ~requested /\ ~changed
          THEN /\ status' = "converged" /\ count' = 0 /\ last' = NoState
          ELSE IF count >= MaxReruns
            THEN /\ status' = "limit" /\ UNCHANGED <<count, last>>
            ELSE IF ~changed /\ source # Unknown /\ last # NoState /\ Same(source, last)
              THEN /\ status' = "no-progress" /\ UNCHANGED <<count, last>>
              ELSE /\ status' = "running" /\ count' = count + 1
                   /\ last' = IF source = Unknown THEN NoState ELSE source
Next == \E source \in Sources \cup {Unknown}, requested \in BOOLEAN, changed \in BOOLEAN :
          Decide(source, requested, changed)
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK == /\ count \in 0..MaxReruns /\ last \in Sources \cup {NoState}
          /\ current \in Sources \cup {NoState, Unknown}
          /\ status \in {"running", "converged", "limit", "no-progress"}
NoFalseNoProgress == status # "no-progress" \/ current = last
Terminates == <>(status # "running")
=============================================================================
