----------------------------- MODULE RerunPolicy -----------------------------
EXTENDS Naturals

Sources == [trace : {"Aa", "BB", "CC"}, aux : {"first", "second"}]
NoState == [trace |-> "none", aux |-> "none"]
Unknown == [trace |-> "unknown", aux |-> "unknown"]
Initial == [count |-> 0, last |-> NoState]
States(limit) == [count : 0..limit, last : Sources \cup {NoState}]

\* Aa and BB collide under the retired 32-bit fingerprint.
SameTrace(exact, a, b) == IF exact THEN a = b
                         ELSE a = b \/ (a \in {"Aa", "BB"} /\ b \in {"Aa", "BB"})
Same(exact, includeAux, a, b) ==
    SameTrace(exact, a.trace, b.trace) /\ (~includeAux \/ a.aux = b.aux)

DecideResult(limit, exact, includeAux, before, source, requested, changed) ==
    IF ~requested /\ ~changed
      THEN [decision |-> "converged", after |-> Initial]
      ELSE IF before.count >= limit
        THEN [decision |-> "limit", after |-> before]
        ELSE IF ~changed /\ source # Unknown /\ before.last # NoState
                /\ Same(exact, includeAux, source, before.last)
          THEN [decision |-> "no-progress", after |-> before]
          ELSE [decision |-> "running",
                after |-> [count |-> before.count + 1,
                           last |-> IF source = Unknown THEN NoState ELSE source]]

ResetInput == [kind |-> "reset", source |-> Unknown, requested |-> FALSE, changed |-> FALSE]
Inputs == {[kind |-> "decide", source |-> source, requested |-> requested, changed |-> changed] :
            source \in Sources \cup {Unknown}, requested \in BOOLEAN, changed \in BOOLEAN}
          \cup {ResetInput}

Step(limit, before, input) ==
    IF input.kind = "reset"
      THEN [decision |-> "reset", after |-> Initial]
      ELSE DecideResult(limit, TRUE, TRUE, before, input.source, input.requested, input.changed)
=============================================================================
