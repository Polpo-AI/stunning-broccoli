-- Run on an isolated DB with all research migrations installed (up to player_survey_v5). Rolls back fixtures.
begin;
set local role service_role;
do $$
declare r record; w record;
begin
 select * into r from public.research_submit_response('giocatori','padel-surveys-v2','{"synthetic":["test"]}',null,repeat('a',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v1');
 assert r.code='accepted';
 assert (select expires_at=acquired_at+interval '90 days' from research_private.survey_responses where id=r.response_id);
 assert (select age_band='14_17' and expires_at=acquired_at+interval '24 months' from research_private.consent_evidence where subject_hash=repeat('a',64));
 select * into r from public.research_submit_response('giocatori','padel-surveys-v2','{"synthetic":["test"]}',null,repeat('a',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v1'); assert r.code='duplicate';
 select * into r from public.research_withdraw('response',repeat('a',64),repeat('d',64)); assert r.code='revoked';
 assert not exists(select 1 from research_private.survey_responses where idempotency_hash=repeat('a',64));
 assert (select withdrawn_at is not null from research_private.consent_evidence where subject_hash=repeat('a',64));
 select * into r from public.research_submit_response('giocatori','padel-surveys-v2','{"synthetic":["test"]}',null,repeat('a',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v1'); assert r.code='conflict';
 select * into r from public.research_submit_contact('synthetic@example.test',true,false,'padel-research-privacy-v1',repeat('e',64),repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert (select expires_at=acquired_at+interval '90 days' from research_private.survey_contacts where id=r.contact_id);
 select * into r from public.research_withdraw('contact',repeat('e',64),repeat('d',64)); assert r.code='revoked';
 assert not exists(select 1 from research_private.survey_contacts where idempotency_hash=repeat('e',64));
 -- Expired consent evidence purges; unexpired proof survives response/contact deletion.
 update research_private.consent_evidence set expires_at=now()-interval '1 second' where subject_hash=repeat('a',64);
 perform public.research_delete_expired();
 assert not exists(select 1 from research_private.consent_evidence where subject_hash=repeat('a',64));
 assert exists(select 1 from research_private.consent_evidence where subject_hash=repeat('e',64));
-- Small cells are absent until there are at least five distinct responses.
 insert into research_private.survey_responses(survey_type,survey_version,answers,idempotency_hash,payload_hash)
 select 'circoli','padel-surveys-v2','{"synthetic_question":["synthetic_answer"]}',lpad(i::text,64,'0'),repeat('b',64) from generate_series(1,4) i;
 assert not exists(select 1 from research_private.response_distribution where question_id='synthetic_question');
 insert into research_private.survey_responses(survey_type,survey_version,answers,idempotency_hash,payload_hash)
 values ('circoli','padel-surveys-v2','{"synthetic_question":["synthetic_answer"]}',lpad('5',64,'0'),repeat('b',64));
 assert (select response_count=5 from research_private.response_distribution where question_id='synthetic_question');
-- v5: player texts kept outside the aggregate view; contact by phone; adults only; old RPCs still work.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}','{"zone":"Prati"}',null,repeat('1',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v2');
 assert r.code='accepted';
 assert (select answer_texts->>'zone'='Prati' from research_private.survey_responses where id=r.response_id);
 begin perform public.research_submit_response('circoli','padel-surveys-v4','{"role":["owner"]}','{"zone":"Prati"}',null,repeat('2',64),repeat('b',64),repeat('c',64),'18_plus','padel-research-privacy-v2'); raise exception 'club texts should be rejected'; exception when check_violation then null; end;
 begin perform public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('3',64),repeat('b',64),repeat('c',64),'18_plus','padel-research-privacy-v1'); raise exception 'v1 privacy should be rejected by v5 rpc'; exception when raise_exception then null; end;
 select * into r from public.research_submit_contact(null,'+393331234567','Anna',true,false,'padel-research-privacy-v2',repeat('4',64),repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert (select email is null and phone='+393331234567' and contact_name='Anna' from research_private.survey_contacts where id=r.contact_id);
 begin perform public.research_submit_contact(null,'+393331234567',null,true,false,'padel-research-privacy-v2',repeat('5',64),repeat('f',64),repeat('c',64),'14_17'); raise exception 'minor contact should be rejected'; exception when raise_exception then null; end;
 begin perform public.research_submit_contact(null,null,null,true,false,'padel-research-privacy-v2',repeat('6',64),repeat('f',64),repeat('c',64),'18_plus'); raise exception 'empty contact should be rejected'; exception when check_violation then null; end;
 insert into research_private.survey_responses(survey_type,survey_version,answers,answer_texts,idempotency_hash,payload_hash)
 select 'giocatori','padel-players-v5','{"sport":["padel"]}','{"zone":"Prati"}',lpad(i::text,64,'7'),repeat('b',64) from generate_series(1,5) i;
 assert not exists(select 1 from research_private.response_distribution where answer_value='Prati');
 assert exists(select 1 from research_private.response_distribution where survey_version='padel-players-v5' and question_id='sport');
-- v3 informativa (email al team): v2 e v3 accettate in transizione, valori ignoti respinti.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('8',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v3'); assert r.code='accepted';
 assert (select privacy_version='padel-research-privacy-v3' from research_private.consent_evidence where purpose='response' and subject_hash=repeat('8',64));
 select * into r from public.research_submit_contact(null,'+393331234568',null,true,false,'padel-research-privacy-v3',repeat('9',64),repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert public.research_notification_allowed();
 select * into w from public.research_withdraw('response',repeat('8',64),repeat('9',64)); assert w.code='revoked' and w.email_notified;
 select * into w from public.research_withdraw('response',repeat('a',64),repeat('9',64)); assert w.code='revoked' and not w.email_notified;
-- v4 informativa: risposte a 12 mesi solo con consenso v4; v3 resta a 90 giorni; recapiti sempre a 90 giorni.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('d',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v4'); assert r.code='accepted';
 assert (select expires_at = acquired_at + interval '12 months' from research_private.survey_responses where idempotency_hash=repeat('d',64));
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('e',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v3'); assert r.code='accepted';
 assert (select expires_at <= acquired_at + interval '91 days' from research_private.survey_responses where idempotency_hash=repeat('e',64));
 select * into r from public.research_submit_contact(null,'+393331234569',null,true,false,'padel-research-privacy-v4',repeat('f',63)||'0',repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert (select expires_at <= acquired_at + interval '91 days' from research_private.survey_contacts where idempotency_hash=repeat('f',63)||'0');
 select * into w from public.research_withdraw('response',repeat('d',64),repeat('9',64)); assert w.code='revoked' and w.email_notified;
 begin perform public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('0',64),repeat('b',64),repeat('c',64),'18_plus','padel-research-privacy-v5'); raise exception 'unknown privacy should be rejected'; exception when raise_exception then null; end;
end $$;
set local role anon;
do $$ begin
 begin perform public.research_withdraw('response',repeat('a',64),repeat('d',64)); raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
 begin perform 1 from research_private.survey_responses; raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
end $$;
rollback;
