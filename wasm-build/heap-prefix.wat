(module
  (import "env" "memory" (memory 1))
  (func (export "suffix") (param $end i32) (result i32)
    (block $done
      (loop $scan
        (br_if $done (i32.eqz (local.get $end)))
        (br_if $done
          (v128.any_true
            (v128.or
              (v128.or
                (v128.load (i32.sub (local.get $end) (i32.const 16)))
                (v128.load (i32.sub (local.get $end) (i32.const 32))))
              (v128.or
                (v128.load (i32.sub (local.get $end) (i32.const 48)))
                (v128.load (i32.sub (local.get $end) (i32.const 64)))))))
        (local.set $end (i32.sub (local.get $end) (i32.const 64)))
        (br $scan)))
    (local.get $end)))
