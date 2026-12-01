-- Carried (k): every upload is sent as application/octet-stream, so a file's own
-- claimed type is never trusted. The buckets accept only that type; file_size_limit is unchanged.
update storage.buckets
   set allowed_mime_types = '{application/octet-stream}'
 where id in ('lectures', 'questions', 'solutions', 'submissions');
