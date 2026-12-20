-- Run this in Supabase SQL Editor to insert your 16 customers directly into the database
INSERT INTO customers (name, gym_name, phone, address, status, lead_source, business_id)
VALUES
  ('Nathushan Kumar', 'Chennai Silks', '0777285879', 'Chennai Silks No 519, Galle Road, Wellawatte, Colombo 06', 'Active', 'Invoice History', 'biz_main'),
  ('Asanka', 'Color Fitness Gym', '0771231866', 'Kirigampamunuwa Road, Polgasowita, Mattegoda', 'Active', 'Invoice History', 'biz_main'),
  ('Saliya', 'Saliya', '0771622438', 'No 101, Esther Road, Narahenpita', 'Active', 'Invoice History', 'biz_main'),
  ('Siwa', 'Chennai Silks (Siwa)', '0766881978', '', 'Active', 'Invoice History', 'biz_main'),
  ('PABC', 'PABC', '0114667222', 'Pan Asia Bank PLC 450 Galle Rd, Colombo 03', 'Active', 'Invoice History', 'biz_main'),
  ('Shaan', 'KORE (pvt) ltd', '0771117412', 'Sri Lanka tennis association, Colombo 6', 'Active', 'Invoice History', 'biz_main'),
  ('Nuwan', 'My Fitness Gym', '0773506640', 'No.360/7/D, colombo rd, Peradeniya', 'Active', 'Invoice History', 'biz_main'),
  ('Saranga', 'Fitness Arcade', '0767320223', 'No.103 Salgas Junction, Polgasowita', 'Active', 'Invoice History', 'biz_main'),
  ('Dr Ananda Jayawardena', 'CSC Fitness', '0772380999', '680, Peradeniya road, Kandy', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Shashi Dissanayake', 'Yongwon Fitness', '0705553997', '', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Fedrik Peter', 'Eyerax Technology', '0707774861', '94/3 Cemetery Rd, Negombo', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Dhananjaya', 'Catseye Gym', '0763592917', 'Colombo Main Road, Negombo', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Kasun Nissanka', 'Fit Focus Gym', '0769286362', 'Buddhagaya Mawatha, Mayilagas Handiya, Anuradhapura', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Sidath', 'Target Fitness', '0777888637', '', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Nadira Kariyawasam', 'Power Win Fitness', '0777008816', '', 'Active', 'Invoice History', 'biz_main'),
  ('Mr Jayantha Ekanayake', 'Teshal Fitness Club', '', '', 'Active', 'Invoice History', 'biz_main')
ON CONFLICT DO NOTHING;
