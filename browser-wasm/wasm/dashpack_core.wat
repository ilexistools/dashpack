(module
  (memory (export "memory") 2)

  (func $read_u16 (param $ptr i32) (result i32)
    local.get $ptr
    i32.load8_u
    local.get $ptr
    i32.const 1
    i32.add
    i32.load8_u
    i32.const 8
    i32.shl
    i32.or
  )

  (func $read_u32 (param $ptr i32) (result i32)
    local.get $ptr
    call $read_u16
    local.get $ptr
    i32.const 2
    i32.add
    call $read_u16
    i32.const 16
    i32.shl
    i32.or
  )

  (func (export "validate_header") (param $ptr i32) (param $len i32) (result i32)
    local.get $len
    i32.const 108
    i32.lt_u
    if
      i32.const 1
      return
    end

    local.get $ptr
    i32.load8_u
    i32.const 68
    i32.ne
    local.get $ptr
    i32.const 1
    i32.add
    i32.load8_u
    i32.const 65
    i32.ne
    i32.or
    local.get $ptr
    i32.const 2
    i32.add
    i32.load8_u
    i32.const 83
    i32.ne
    i32.or
    local.get $ptr
    i32.const 3
    i32.add
    i32.load8_u
    i32.const 72
    i32.ne
    i32.or
    local.get $ptr
    i32.const 4
    i32.add
    i32.load8_u
    i32.const 80
    i32.ne
    i32.or
    local.get $ptr
    i32.const 5
    i32.add
    i32.load8_u
    i32.const 87
    i32.ne
    i32.or
    local.get $ptr
    i32.const 6
    i32.add
    i32.load8_u
    i32.const 48
    i32.ne
    i32.or
    local.get $ptr
    i32.const 7
    i32.add
    i32.load8_u
    i32.const 49
    i32.ne
    i32.or
    if
      i32.const 2
      return
    end

    local.get $ptr
    i32.const 8
    i32.add
    call $read_u16
    i32.const 2
    i32.ne
    if
      i32.const 3
      return
    end

    i32.const 0
  )

  (func (export "manifest_data_offset") (param $ptr i32) (param $len i32) (result i32)
    (local $count i32)
    (local $cursor i32)
    (local $index i32)
    (local $path_len i32)

    local.get $len
    i32.const 4
    i32.lt_u
    if
      i32.const -1
      return
    end

    local.get $ptr
    call $read_u32
    local.set $count

    local.get $ptr
    i32.const 4
    i32.add
    local.set $cursor

    i32.const 0
    local.set $index

    block $done
      loop $loop
        local.get $index
        local.get $count
        i32.ge_u
        br_if $done

        local.get $cursor
        i32.const 4
        i32.add
        local.get $ptr
        local.get $len
        i32.add
        i32.gt_u
        if
          i32.const -1
          return
        end

        local.get $cursor
        call $read_u32
        local.set $path_len

        local.get $cursor
        i32.const 4
        i32.add
        local.set $cursor

        local.get $cursor
        local.get $path_len
        i32.add
        i32.const 16
        i32.add
        local.get $ptr
        local.get $len
        i32.add
        i32.gt_u
        if
          i32.const -1
          return
        end

        local.get $cursor
        local.get $path_len
        i32.add
        i32.const 16
        i32.add
        local.set $cursor

        local.get $index
        i32.const 1
        i32.add
        local.set $index

        br $loop
      end
    end

    local.get $cursor
    local.get $ptr
    i32.sub
  )
)
