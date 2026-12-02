(module
  (import "env" "memory" (memory 1))
  ;; The caller supplies 4 KiB aligned bounds within the current memory extent.
  ;; Each iteration examines exactly 64 bytes; no memory is written.
  (func (export "next") (param $at i32) (param $end i32) (result i32)
    (block $done
      (loop $scan
        (br_if $done (i32.ge_u (local.get $at) (local.get $end)))
        (if
          (v128.any_true
            (v128.or
              (v128.or
                (v128.load (local.get $at))
                (v128.load offset=16 (local.get $at)))
              (v128.or
                (v128.load offset=32 (local.get $at))
                (v128.load offset=48 (local.get $at)))))
          (then (return (i32.and (local.get $at) (i32.const -4096)))))
        (local.set $at (i32.add (local.get $at) (i32.const 64)))
        (br $scan)))
    (local.get $end)))
