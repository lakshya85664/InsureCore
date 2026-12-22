begin;
create table if not exists deliveries(
 id bigserial primary key, kind text not null check(kind in ('archive','payment','email','sms')),
 ref bigint not null, status text not null default 'queued' check(status in ('queued','done','failed')),
 attempts int not null default 0, due timestamptz not null default now(), receipt uuid, unique(kind,ref));
create index if not exists pending_jobs on deliveries(due,id) where status='queued';
create table if not exists confirmations(claim int primary key references payments, receipt uuid unique not null, confirmed timestamptz default now());
create table if not exists recovery(id bigserial primary key, delivery bigint references deliveries,actor text references parties, recorded timestamptz default now());
create table if not exists reviews(id serial primary key, claim int references claims, actor text references parties, suggestion jsonb not null, disposition text check(disposition in ('acknowledged','dismissed')), recorded timestamptz default now());
create index if not exists decision_history on decisions(claim,id desc);
alter table documents add column if not exists digest text;
alter table documents alter column content drop not null;
update documents set digest=encode(sha256(convert_to(content,'UTF8')),'hex') where digest is null;
create unique index if not exists document_digest on documents(claim,digest);
create or replace function enqueue_ic() returns trigger language plpgsql as $$
begin
 if tg_table_name='documents' then
 new.digest:=encode(sha256(convert_to(new.content,'UTF8')),'hex');
 insert into deliveries(kind,ref) values('archive',new.id);
 elsif tg_table_name='payments' then
 insert into deliveries(kind,ref) values('payment',new.claim);
 else
 insert into deliveries(kind,ref) values ('email',new.seq),('sms',new.seq);
 end if;
 return new;
end$$;
create or replace trigger queue_doc before insert on documents for each row execute function enqueue_ic();
create or replace trigger queue_pay after insert on payments for each row execute function enqueue_ic();
create or replace trigger queue_notice after insert on audit for each row execute function enqueue_ic();
insert into deliveries(kind,ref) select 'archive',id from documents on conflict do nothing;
-- Historic ledger entries intentionally never trigger new payments.
grant usage on schema public to ic_app,ic_worker;
grant select on parties,products,policies,claims,documents,decisions,payments,audit,deliveries,confirmations,reviews to ic_app;
grant insert,update on policies,claims,reviews to ic_app;
grant insert on documents,decisions,payments,audit,confirmations,recovery,deliveries to ic_app;
grant update(status,attempts,due) on deliveries to ic_app;
grant select on documents,deliveries,payments,audit,claims,policies to ic_worker;
grant update(content) on documents to ic_worker;
grant update on deliveries to ic_worker;
grant usage on all sequences in schema public to ic_app;
commit;
