-- =====================================================================
-- OPTIONAL demo data: 2 parents, 3 students, 7 enrolments.
-- Run AFTER schema.sql if you want to click around with example data.
-- Do NOT run this on your live database - the app can deactivate parents
-- and students but not delete them, so demo records would stay forever.
-- Safe to run only once (it does nothing if any parent already exists).
-- =====================================================================

-- Sample parents / students / enrolments (only inserted on an empty database)
do $$
declare
  p1 bigint; p2 bigint; s1 bigint; s2 bigint; s3 bigint;
begin
  if not exists (select 1 from parents) then
    insert into parents (code, name, phone, email, address)
      values ('P0001', 'Encik Ahmad bin Ismail', '012-3456789', 'ahmad@example.com', 'Melaka')
      returning id into p1;
    insert into parents (code, name, phone, email, address)
      values ('P0002', 'Puan Tan Mei Ling', '016-7890123', 'meiling@example.com', 'Melaka')
      returning id into p2;

    insert into students (parent_id, name, school, level) values (p1, 'Aisyah binti Ahmad', 'SK Contoh', 'Standard 5') returning id into s1;
    insert into students (parent_id, name, school, level) values (p1, 'Hakim bin Ahmad',    'SMK Contoh', 'Form 4')     returning id into s2;
    insert into students (parent_id, name, school, level) values (p2, 'Tan Jia Wen',        'SMK Contoh', 'Form 5')     returning id into s3;

    insert into enrolments (student_id, product_id, monthly_fee, class_day)
      select s1, id, price, 'Sat 10:00-12:00' from products where code in ('MTH-P','ENG-P');
    insert into enrolments (student_id, product_id, monthly_fee, class_day)
      select s2, id, price, 'Sun 10:00-12:00' from products where code in ('ADM-S','PHY');
    insert into enrolments (student_id, product_id, monthly_fee, class_day)
      select s3, id, price, 'Sun 14:00-16:00' from products where code in ('ADM-S','CHM','BIO');
  end if;
end $$;
