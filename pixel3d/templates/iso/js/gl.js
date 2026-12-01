'use strict';
// WebGL2 小工具：程序、纹理、FBO、网格
P3.GL = (() => {
  let gl = null;
  const G = {};

  G.init = (canvas) => {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: P3.q.has('shot'), powerPreference: 'high-performance' });
    if (!gl) throw new Error('需要 WebGL2');
    G.gl = gl;
    return gl;
  };

  function compile(type, src, name) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      const lines = src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
      console.error(`[shader ${name}]`, log, '\n', lines);
      throw new Error(`shader ${name}: ${log}`);
    }
    return s;
  }

  // defines: { NAME: value }
  G.program = (name, vs, fs, defines = {}) => {
    const head = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DShadow;\n' +
      Object.entries(defines).map(([k, v]) => `#define ${k} ${v}`).join('\n') + '\n';
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, head + vs, name + '.vs'));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, head + fs, name + '.fs'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link ${name}: ${gl.getProgramInfoLog(p)}`);
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    let unit = 0;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const nm = info.name.replace(/\[0\]$/, '');
      const entry = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size };
      if ([gl.SAMPLER_2D, gl.SAMPLER_2D_SHADOW, gl.UNSIGNED_INT_SAMPLER_2D, gl.INT_SAMPLER_2D].includes(info.type)) entry.unit = unit++;
      u[nm] = entry;
    }
    const prog = { p, u, name };
    p.__n = name;
    prog.use = () => {
      gl.useProgram(p);
      // 重新绑定这个程序上次设置过的纹理（不同程序共用纹理单元，否则会串）
      for (const k in u) { const e = u[k]; if (e.unit !== undefined && e.tex) { gl.activeTexture(gl.TEXTURE0 + e.unit); gl.bindTexture(gl.TEXTURE_2D, e.tex); } }
      return prog;
    };
    prog.set = (k, v) => {
      const e = u[k];
      if (!e) return prog;
      const L = e.loc;
      switch (e.type) {
        case gl.FLOAT: e.size > 1 ? gl.uniform1fv(L, v) : gl.uniform1f(L, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(L, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(L, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(L, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(L, v); break;
        case gl.INT_VEC2: gl.uniform2iv(L, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(L, false, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(L, false, v); break;
        default:
          if (e.unit !== undefined) { e.tex = v; gl.activeTexture(gl.TEXTURE0 + e.unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(L, e.unit); }
      }
      return prog;
    };
    prog.setAll = (obj) => { for (const k in obj) prog.set(k, obj[k]); return prog; };
    return prog;
  };

  G.tex = (w, h, { internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, filter = gl.NEAREST, data = null, wrap = gl.CLAMP_TO_EDGE } = {}) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    t.w = w; t.h = h;
    return t;
  };
  G.depthTex = (w, h, compare = false) => {
    const t = G.tex(w, h, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT });
    if (compare) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    return t;
  };
  G.fbo = (colors, depth) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    colors.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0));
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
    if (!colors.length) gl.readBuffer(gl.NONE);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('FBO incomplete ' + st.toString(16));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return f;
  };

  // 静态网格：交错 [pos3, nrm3, mat3] = 9 floats
  G.mesh = (data) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW);
    const S = 36;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 24);
    gl.bindVertexArray(null);
    return { vao, count: data.length / 9, draw() { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, this.count); } };
  };

  // 实例化精灵：每实例 [pos3, nrm3, p0 4, p1 4] = 14 floats
  G.sprites = (inst) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    const arr = inst instanceof Float32Array ? inst : new Float32Array(inst);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    const S = 56;
    const attr = (loc, n, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, S, off); gl.vertexAttribDivisor(loc, 1); };
    attr(1, 3, 0); attr(2, 3, 12); attr(3, 4, 24); attr(4, 4, 40);
    gl.bindVertexArray(null);
    const o = {
      vao, ib, count: arr.length / 14,
      update(a) { gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); o.count = a.length / 14; },
      draw() { if (!o.count) return; gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, o.count); },
    };
    return o;
  };

  G.quad = () => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindVertexArray(null);
    return { draw() { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); } };
  };
  return G;
})();
