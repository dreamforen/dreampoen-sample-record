/* Private company attachments. Multipart permits keep a single company_documents record. */
(function (global) {
  'use strict';

  const bucketName = 'company-documents';
  const tableName = 'company_documents';
  const MiB = 1024 * 1024;
  const defaultPartBytes = 4 * MiB;
  const smallestPartBytes = 64 * 1024;
  const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  const multipartPath = new RegExp('^(' + uuid + ')/permit-(' + uuid + ')/parts-v1-([1-9][0-9]*)-([1-9][0-9]*)/000001\\.pdf$', 'i');

  function check(result) {
    if (result?.error) throw result.error;
    return result?.data;
  }

  function isFileSizeError(error) {
    const detail = [error?.code, error?.error, error?.message].join(' ');
    if (/quota|insufficient.?storage|out.of.space|billing|capacity|할당량/i.test(detail)) return false;
    return Number(error?.statusCode || error?.status) === 413 ||
      /entity.?too.?large|payload.?too.?large|file.?too.?large|maximum allowed size|exceed(?:s|ed)? the (?:maximum )?file size/i.test(detail);
  }

  function definitelyRejected(error) {
    const status = Number(error?.statusCode || error?.status);
    return status >= 400 && status < 500 && status !== 408 ||
      /^(?:AccessDenied|Duplicate|KeyAlreadyExists|InvalidMimeType|EntityTooLarge)$/.test(String(error?.code || error?.error));
  }

  function partPath(prefix, index) {
    return prefix + '/' + String(index + 1).padStart(6, '0') + '.pdf';
  }

  function layout(row) {
    const path = String(row?.storage_path || '');
    const match = path.match(multipartPath);
    if (!match) return null;
    const partBytes = Number(match[3]), count = Number(match[4]);
    if (match[1].toLowerCase() !== String(row.company_id).toLowerCase() ||
        !Number.isSafeInteger(partBytes) || partBytes < smallestPartBytes || partBytes > defaultPartBytes ||
        !Number.isSafeInteger(count) || count > 999999 || count !== Math.ceil(Number(row.file_size) / partBytes)) {
      throw Error('신고증명서의 저장 경로와 크기 정보가 일치하지 않습니다.');
    }
    return { prefix: path.slice(0, path.lastIndexOf('/')), partBytes, count };
  }

  async function removePaths(bucket, paths) {
    // Storage removes at most 1000 keys per request.
    for (let at = 0; at < paths.length; at += 1000) check(await bucket.remove(paths.slice(at, at + 1000)));
  }

  function pathsFor(row) {
    const info = layout(row);
    if (!info) return [row.storage_path];
    return Array.from({ length: info.count }, (_, index) => partPath(info.prefix, index));
  }

  function newId() {
    if (global.crypto.randomUUID) return global.crypto.randomUUID();
    const bytes = global.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function interrupted() {
    return new DOMException('업체 문서를 처리하는 동안 보기가 닫혔거나 로그인 계정이 변경되었습니다.', 'AbortError');
  }

  function journalScope(client, userId, companyId) {
    return 'df_permit_parts_v1/' + [client.supabaseUrl, userId, companyId].map(encodeURIComponent).join('/') + '/';
  }

  function note(key, row, count, active, locked) {
    // Keep only the generated private path and sizes. Never persist the local file or its name.
    try {
      if (!count) global.localStorage.removeItem(key);
      else global.localStorage.setItem(key, JSON.stringify({ company_id: row.company_id, storage_path: row.storage_path,
        file_size: row.file_size, count, active, locked, updated: Date.now() }));
    } catch (_) { /* Browsers without local storage still roll back directly. */ }
  }

  async function recover({ client, userId, companyId, isCurrent }) {
    const scope = journalScope(client, userId, companyId);
    let keys;
    try { keys = Object.keys(global.localStorage).filter(key => key.startsWith(scope)); }
    catch (_) { return; }

    for (const key of keys) {
      if (!isCurrent()) return;
      async function clean(lockHeld) {
        const item = JSON.parse(global.localStorage.getItem(key));
        if (!item || !isCurrent()) return;
        // A request can still reach the server shortly after its tab closes. Defer active journals.
        if (item.active && (!item.locked || !lockHeld || Date.now() - item.updated < 120000)) return;
        const info = layout(item), match = String(item.storage_path).match(multipartPath);
        if (!info || item.company_id !== companyId || key !== scope + match[2] ||
            !Number.isInteger(item.count) || item.count < 1 || item.count > info.count) return;
        const stored = check(await client.from(tableName).select('id').eq('company_id', companyId)
          .eq('storage_path', item.storage_path).maybeSingle());
        if (!isCurrent()) return;
        if (!stored) {
          const keys = Array.from({ length: item.count }, (_, i) => partPath(info.prefix, i));
          await removePaths(client.storage.from(bucketName), keys);
        }
        note(key, item, 0);
      }
      try {
        if (global.navigator?.locks) {
          await global.navigator.locks.request(key, { ifAvailable: true }, lock => lock ? clean(true) : undefined);
        } else await clean(false);
      } catch (_) { /* Keep pending paths until the original account can verify and clean them. */ }
    }
  }

  async function removeDeleted({ client, userId, row, paths, isCurrent }) {
    const match = String(row.storage_path).match(multipartPath);
    const key = match && journalScope(client, userId, row.company_id) + match[2];
    if (key) note(key, row, paths.length, false, false);
    if (!isCurrent()) throw interrupted();
    await removePaths(client.storage.from(bucketName), paths);
    if (key) note(key, row, 0);
  }

  function save(args) {
    const id = newId(), key = journalScope(args.client, args.userId, args.companyId) + id;
    const locks = global.navigator?.locks;
    if (locks) return locks.request(key, () => storeFile(args, id, key, true));
    return storeFile(args, id, key, false);
  }

  async function storeFile({ client, companyId, userId, file, docType, path, isCurrent, progress }, id, journalKey, locked) {
    const bucket = client.storage.from(bucketName);
    const permit = docType === '신고증명서' && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
    const mime = permit ? 'application/pdf' : file.type || 'application/octet-stream';
    const options = { contentType: mime, upsert: false };
    const guard = () => { if (!isCurrent()) throw interrupted(); };
    let completed = [];
    let keepObjects = false, partsRow;
    const recordParts = (count, active) => { if (partsRow) note(journalKey, partsRow, count, active, locked); };

    async function uploadParts(partBytes) {
      const prefixId = companyId + '/permit-' + id;
      while (true) {
        const count = Math.ceil(file.size / partBytes);
        if (count > 999999) throw Error('신고증명서의 분할 저장 개수가 너무 많습니다. 저장소의 파일당 제한을 확인해주세요.');
        const prefix = prefixId + '/parts-v1-' + partBytes + '-' + count;
        partsRow = { company_id: companyId, file_size: file.size, storage_path: partPath(prefix, 0) };
        for (let index = 0; index < count; index++) {
          guard();
          const key = partPath(prefix, index);
          const start = index * partBytes, end = Math.min(file.size, start + partBytes);
          // Include this unique key before sending: a lost response may still have created it.
          completed.push(key);
          recordParts(completed.length, true);
          let error;
          try { check(await bucket.upload(key, file.slice(start, end, mime), options)); }
          catch (e) { error = e; }
          if (error) {
            if (definitelyRejected(error) || isFileSizeError(error)) { completed.pop(); recordParts(completed.length, true); }
            if (index === 0 && isFileSizeError(error) && partBytes > smallestPartBytes) {
              partBytes = Math.max(smallestPartBytes, Math.floor(partBytes / 2));
              break;
            }
            throw error;
          }
          progress(end);
          if (index === count - 1) return partPath(prefix, 0);
        }
      }
    }

    try {
      guard();
      let useParts = permit && file.size > 6 * MiB;
      if (!useParts) {
        completed.push(path);
        try { check(await bucket.upload(path, file, options)); }
        catch (error) {
          if (definitelyRejected(error) || isFileSizeError(error)) completed.pop();
          if (!permit || file.size <= smallestPartBytes || !isFileSizeError(error)) throw error;
          useParts = true;
        }
        if (!useParts) progress(file.size);
      }
      if (useParts) {
        const firstSize = Math.min(defaultPartBytes, Math.max(smallestPartBytes, Math.ceil(file.size / 2)));
        path = await uploadParts(firstSize);
      }
      guard();
      const row = {
        company_id: companyId, doc_type: docType, file_name: file.name, storage_path: path,
        mime_type: mime, file_size: file.size, uploaded_by: userId
      };
      // Preserve the original if the metadata insert committed but its response was lost.
      try {
        const saved = check(await client.from(tableName).insert(row).select('*').single());
        if (!saved) throw Error('업체 첨부문서 등록 결과를 확인하지 못했습니다.');
        recordParts(0);
        return saved;
      } catch (insertError) {
        keepObjects = true;
        guard();
        let saved;
        try {
          saved = check(await client.from(tableName).select('id').eq('company_id', companyId)
            .eq('storage_path', path).maybeSingle());
        } catch (_) {
          throw Error('첨부 목록 등록 결과를 확인하지 못했습니다. 연결을 확인한 뒤 업체 첨부문서 목록을 새로 열어주세요.');
        }
        if (saved) { recordParts(0); return saved; }
        keepObjects = false;
        throw insertError;
      }
    } catch (error) {
      if (!keepObjects && completed.length && isCurrent()) {
        recordParts(completed.length, false);
        try { await removePaths(bucket, completed); recordParts(0); }
        catch (_) { throw Error((error.message || error) + '\n전송 중인 파일 일부를 정리하지 못했습니다. 저장소 연결을 확인해주세요.'); }
      }
      if (!isCurrent() && !keepObjects) recordParts(completed.length, false);
      throw error;
    }
  }

  async function readPdf(client, row, isCurrent, progress) {
    const info = layout(row);
    if (!info) return null;
    const bucket = client.storage.from(bucketName), blobs = [];
    let read = 0;
    for (let index = 0; index < info.count; index++) {
      if (!isCurrent()) throw interrupted();
      const blob = check(await bucket.download(partPath(info.prefix, index)));
      const expected = Math.min(info.partBytes, Number(row.file_size) - read);
      if (!(blob instanceof Blob) || blob.size !== expected) throw Error('신고증명서의 일부를 온전히 불러오지 못했습니다. 다시 열어주세요.');
      blobs.push(blob);
      read += blob.size;
      progress?.(read);
    }
    if (!isCurrent()) throw interrupted();
    return new Blob(blobs, { type: 'application/pdf' });
  }

  global.DFCompanyDocumentUpload = { save, readPdf, pathsFor, removeDeleted, recover, isFileSizeError, interrupted };
})(window);
