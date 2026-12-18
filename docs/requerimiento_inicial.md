construir una aplicación para manejar solicitudes de servicio que los usuarios de una Don Yeyo le hacen al equipo de sistemas (tanto de soporte sobre sistemas existentes como de nuevos proyectos, mantenimiento de equipamiento tecnológico, de indole software, hardware e infraestructura).

El nucleo de persistencia de datos debería ser la tabla de base de datos solicitudes.
El usuario deberia poder adjuntar uno o más archivos (fotos, documentos) siempre que cumplan las normas de seguridad, por ejemplo, no permitir .exe's.

si bien los usuarios deben loguearse al sistema mediente microsoft con su cuenta 365
 el distema debe permitir a sociar uno o mas usuarios a uno o mas personas a ser notificadas. Con esto se busca que por ejemplo los supervisores de un area, se notifiquen de que un colaborador de su area está solicitando algo. Poder configurar por usuario y area cuando una solicitud requiere aprobación de uno de sus lideres inmediatos.

 a la tabla de solicitudes, asociar una tabla novedades con un campo de tipo. Esta tabla deberia poder registrar cronológicamente todo lo relacionado a esa solicitud, desde mensajes del usuario, respuestas desde los administradores del sistema, sucesos privados para el equipo de sistemas, etc.
 Permitiendo adjuntar documentos tambien.

 Cuando una novedad es de tipo respuesta, el sistema deberia enviar un email al usuario y/o lideres asociados.
Seria bueno contar con integración sistema de mensajeria empresarial Teams

Por supuesto el sistema debe contar con un completo shboard de inicio

Soportar roles de usuario, por ejemplo
solicitantes, responsables (jefes, lideres, responsables de areas a ser notificados), sysadmin (control total del sistema), hardware, software, helpdesk, proyectos, pudiendo tener asignado uno o mas roles


El sistema debe contar con un backlog, poder definir sprints, con epicas, tareas y subtareas. Las tareas y las epicas deberían poder cambiar de estado segun un workflow. Pudiendo visualizarse en un kambas como Jira.

Las solicitudes tambien deberian poder tipificarse o categorizarse.

Las tareas deberian poder clonarse y encadenarse, definir cual bloquea o es bloqueada por cual, etc

Opcionalmente poder asignar areas a los usuarios

Los solicitantes deben contar con un portal para hacer traking de sus solicitudes, revisar estados, mensajes de sistemas, etc

Contemplar una tabla de auditoria alimentada por los triggers que consideres necesarios

el formulario de solicitudes deberia contar con cierta inteligencia en cuanto a los datos que solicita dependiendo del tipo de solicitud

el usuario deberia poder ver todo el historico de sus solicitudes y los lideres deberian poder ver el histórico de todas las solicitudes de sus colaboradores

el usuario deberia contar con un campo de prioridad de la solicitud pero sistemas debe definirla evaluando los objetivos de la empresa

contemplar una tabla de objetivos por usuario de sistemas, agrupados por mes, es decir, por ejemplo poder definir cuales son los objetivos para el mes de enero de 2027 para Gabriel

Poder asociar objetivos con epicas y tareas

Incorporar una seccion de configuraciones con todo lo que se te ocurra que podria configurarse

Incorporar filtros en las grillas
cuando se visualiza en modo mobile, hacer que los registros de las grillas se conviertan en cards apilables con labels y sus valores para que el usuario no necesite hacer scroll

posibilidad de generar informes en base a las novedades de avances sobre una tarea para un rango de fechas dado
informes para gerencia
definir en configuracion cuales son los emails para el envio de informes periodicos

agrega cualquier cosa, feature, caracteristica, interface que te parezca importante o relevante para este tipo de sistemas

recuerda que debe servir tanto para soporte como para proyectos
