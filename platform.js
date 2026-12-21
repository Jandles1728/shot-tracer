// Standalone platform layer: gives the app the same services it gets inside claude.ai.
// - downloads: hands the finished video to the phone's share sheet (Save Video puts it in Photos)
// - db / user / assets: Supabase sync when config.js has keys and you're signed in; otherwise the app
//   keeps projects and clips on this device.
(function () {
  if (window.claude) return;
  var cfg = window.TRACER_CONFIG || {};
  var mime = function (n) { return /\.webm$/i.test(n) ? 'video/webm' : /\.png$/i.test(n) ? 'image/png' : 'video/mp4'; };

  var downloads = {
    save: async function (req) {
      var name = req.filename || 'video.mp4', data = req.data;
      var file = data instanceof File ? data : new File([data], name, { type: mime(name) });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return { status: 'saved' }; }
        catch (e) { if (e && e.name === 'AbortError') throw { code: 'declined', message: 'Cancelled' }; }
      }
      var a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
      return { status: 'saved' };
    }
  };

  var services = { downloads: downloads };
  var ready = Promise.resolve();

  if (cfg.supabaseUrl && cfg.supabaseKey) {
    ready = new Promise(function (res) {
      var sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
      sc.onload = res; sc.onerror = res; document.head.appendChild(sc);
    }).then(async function () {
      if (!window.supabase) return;
      var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
      var sess = (await sb.auth.getSession()).data.session;
      signInBar(sb, sess);
      if (!sess) return;
      var uid = sess.user.id, base = cfg.supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/public/clips/';
      window.blobURL = function (id) { return base + id; };
      services.user = { id: async function () { return uid; } };
      var snap = function (row) { return { id: row.id, exists: true, data: function () { return row.data; }, metadata: { fromCache: false } }; };
      services.db = {
        collection: function () {
          return {
            get: async function () {
              var r = await sb.from('projects').select('id,data').eq('user_id', uid);
              if (r.error) throw { code: 'unavailable', message: r.error.message };
              var docs = r.data.map(snap);
              return { docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
            },
            doc: function (id) {
              return {
                set: async function (data) {
                  var r = await sb.from('projects').upsert({ id: id, user_id: uid, data: data, updated_at: new Date().toISOString() });
                  if (r.error) throw { code: 'unavailable', message: r.error.message };
                },
                delete: async function () { await sb.from('projects').delete().eq('id', id).eq('user_id', uid); }
              };
            }
          };
        }
      };
      services.assets = {
        upload: async function (blob, opt) {
          var type = (opt && opt.type) || blob.type || 'video/mp4', ext = type === 'video/webm' ? 'webm' : 'mp4';
          var id = uid + '/' + crypto.randomUUID().replace(/-/g, '') + '.' + ext;
          var r = await sb.storage.from('clips').upload(id, blob, { contentType: type, upsert: false });
          if (r.error) throw { code: 'upstream_error', message: r.error.message };
          return { id: id, url: base + id, sizeBytes: blob.size, contentType: type };
        },
        delete: async function (id) { await sb.storage.from('clips').remove([id]); return { deleted: true }; }
      };
    });
  }

  function signInBar(sb, sess) {
    var bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:50;background:#0a1712;color:#eef4ee;padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;gap:8px;align-items:center;flex-wrap:wrap;font:15px Barlow,system-ui,sans-serif;border-top:1px solid #23402f';
    if (sess) {
      bar.innerHTML = '<span style="flex:1">Syncing as <b></b></span><button style="min-height:40px;border-radius:10px;border:1px solid #23402f;background:#11241b;color:inherit;padding:0 12px">Sign out</button>';
      bar.querySelector('b').textContent = sess.user.email || 'you';
      bar.querySelector('button').onclick = async function () { await sb.auth.signOut(); location.reload(); };
      bar.style.position = 'static';
    } else {
      bar.innerHTML = '<span style="flex:1 1 100%">Sign in to sync your projects between phone and computer.</span><input type="email" placeholder="you@email.com" style="flex:1;min-height:40px;border-radius:10px;border:1px solid #23402f;background:#11241b;color:inherit;padding:0 10px;font-size:16px"><button style="min-height:40px;border-radius:10px;border:0;background:#ff3b30;color:#fff;padding:0 14px;font-weight:600">Email me a link</button><button data-x style="min-height:40px;border-radius:10px;border:1px solid #23402f;background:transparent;color:inherit;padding:0 12px">Later</button>';
      var inp = bar.querySelector('input'), go = bar.querySelector('button'), msg = bar.querySelector('span');
      go.onclick = async function () {
        if (!inp.value) return;
        var r = await sb.auth.signInWithOtp({ email: inp.value, options: { emailRedirectTo: location.href.split('#')[0] } });
        msg.textContent = r.error ? ('Could not send: ' + r.error.message) : 'Check your email and open the link on this device.';
      };
      bar.querySelector('[data-x]').onclick = function () { bar.remove(); };
    }
    (document.body ? Promise.resolve() : new Promise(function (r) { document.addEventListener('DOMContentLoaded', r); })).then(function () { document.body.appendChild(bar); });
  }

  window.claude = { use: async function (name) { await ready; return services[name] || null; } };
})();
