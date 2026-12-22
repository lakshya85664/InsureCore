begin;
create table if not exists parties(handle text primary key, role text not null);
insert into parties values ('maya','holder'),('arun','holder'),('agent','agent'),('underwriter','underwriter'),('claims','claims'),('finance','finance'),('admin','admin') on conflict do nothing;
create table if not exists products(plan text primary key, coverage text not null);
insert into products values ('essential','Collision'),('plus','Collision and theft') on conflict do nothing;
create table if not exists policies(
 id serial primary key, owner text not null references parties, plan text not null references products,
 insured integer not null check(insured between 50000 and 2000000), premium numeric(12,2) not null check(premium>0),
 version text not null, status text not null check(status in ('quoted','active')),
 starts date not null, ends date not null check(ends>=starts), nominee text not null default '');
create index if not exists portfolio on policies(owner,id desc);
create table if not exists claims(
 id serial primary key, policy integer not null references policies, incident date not null, cause text not null,
 loss integer not null check(loss>0), payout integer not null check(payout>0), reviewer text references parties,
 status text not null check(status in ('filed','review','declined','appealed','approved','settled')),
 created timestamptz default now(), closed timestamptz, unique(policy,incident,cause));
create index if not exists by_policy on claims(policy,id desc);
create table if not exists documents(id serial primary key, claim integer not null references claims, content text not null check(length(content) between 1 and 12000));
create unique index if not exists unique_doc on documents(claim,md5(content));
create table if not exists decisions(id serial primary key, claim integer not null references claims, actor text not null references parties, action text not null, reason text not null, recorded timestamptz default now());
create unique index if not exists one_approval on decisions(claim) where action='approve';
create table if not exists payments(claim integer primary key references claims, amount integer not null check(amount>0), receipt uuid unique not null);
create table if not exists audit(seq bigserial primary key, actor text not null references parties, action text not null, ref integer not null, nonce uuid not null, fingerprint text not null, recorded timestamptz default now(), unique(actor,nonce));
create or replace function immutable() returns trigger language plpgsql as $$begin raise exception 'Append only'; end$$;
create or replace trigger protect before update or delete or truncate on audit for each statement execute function immutable();
commit;
