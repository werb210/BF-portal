/* BF_PORTAL_BLANK_SCREEN_HEAL_v1 - if the app has not drawn anything 10 s after load (a stale saved copy of
         the portal), drop the saved copy and reload once. The flag stops a reload loop. */
      window.addEventListener("load", function () {
        setTimeout(function () {
          var root = document.getElementById("root");
          if (!root || root.innerHTML.length > 0) { try { sessionStorage.removeItem("bfHealed"); } catch (e) {} return; }
          try { if (sessionStorage.getItem("bfHealed")) return; sessionStorage.setItem("bfHealed", "1"); } catch (e) { return; }
          var jobs = [];
          if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
          if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
          Promise.all(jobs).catch(function () {}).then(function () { location.reload(); });
        }, 10000);
      });
