-- MySQL dump 10.13  Distrib 8.0.19, for Win64 (x86_64)
--
-- Host: dydb2-instance-1.cz8kik28igwg.us-east-1.rds.amazonaws.com    Database: myjira_db
-- ------------------------------------------------------
-- Server version	8.0.42

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
SET @MYSQLDUMP_TEMP_LOG_BIN = @@SESSION.SQL_LOG_BIN;
SET @@SESSION.SQL_LOG_BIN= 0;

--
-- GTID state at the beginning of the backup 
--

SET @@GLOBAL.GTID_PURGED=/*!80000 '+'*/ '';

--
-- Table structure for table `Areas`
--

DROP TABLE IF EXISTS `Areas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Areas` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Contenido_Sprint`
--

DROP TABLE IF EXISTS `Contenido_Sprint`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Contenido_Sprint` (
  `Contenido_Sprint_ID` int NOT NULL AUTO_INCREMENT,
  `Sprint_ID` int NOT NULL,
  `Solicitud_ID` int NOT NULL,
  PRIMARY KEY (`Contenido_Sprint_ID`),
  UNIQUE KEY `uq_sprint_solicitud` (`Sprint_ID`,`Solicitud_ID`),
  KEY `fk_contenidosprint_solicitud` (`Solicitud_ID`),
  CONSTRAINT `fk_contenidosprint_solicitud` FOREIGN KEY (`Solicitud_ID`) REFERENCES `Solicitudes` (`Solicitud_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_contenidosprint_sprint` FOREIGN KEY (`Sprint_ID`) REFERENCES `Sprints` (`Sprint_ID`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Estados`
--

DROP TABLE IF EXISTS `Estados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Estados` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Tipo_de_estado` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`),
  KEY `fk_estados_tipo` (`Tipo_de_estado`),
  CONSTRAINT `fk_estados_tipo` FOREIGN KEY (`Tipo_de_estado`) REFERENCES `Tipos_de_estado` (`Codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Estados_x_Tableros`
--

DROP TABLE IF EXISTS `Estados_x_Tableros`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Estados_x_Tableros` (
  `Estados_x_Tableros_ID` int NOT NULL AUTO_INCREMENT,
  `Codigo_Tablero` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Codigo_Tipo_de_solicitud` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `Codigo_Estado` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `orden` int NOT NULL DEFAULT '1',
  PRIMARY KEY (`Estados_x_Tableros_ID`),
  KEY `fk_ext_tablero` (`Codigo_Tablero`),
  KEY `fk_ext_tipo` (`Codigo_Tipo_de_solicitud`),
  KEY `fk_ext_estado` (`Codigo_Estado`),
  CONSTRAINT `fk_ext_estado` FOREIGN KEY (`Codigo_Estado`) REFERENCES `Estados` (`Codigo`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ext_tablero` FOREIGN KEY (`Codigo_Tablero`) REFERENCES `Tableros` (`Codigo`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ext_tipo` FOREIGN KEY (`Codigo_Tipo_de_solicitud`) REFERENCES `Tipos_de_solicitud` (`Codigo`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Grupo_Herramientas`
--

DROP TABLE IF EXISTS `Grupo_Herramientas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Grupo_Herramientas` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Herramientas`
--

DROP TABLE IF EXISTS `Herramientas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Herramientas` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Grupo_herramientas` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`),
  KEY `fk_herramientas_grupo` (`Grupo_herramientas`),
  CONSTRAINT `fk_herramientas_grupo` FOREIGN KEY (`Grupo_herramientas`) REFERENCES `Grupo_Herramientas` (`Codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Novedades`
--

DROP TABLE IF EXISTS `Novedades`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Novedades` (
  `Novedad_ID` int NOT NULL AUTO_INCREMENT,
  `Solicitud_ID` int NOT NULL,
  `Novedad_Tipo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Visibilidad` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Publico' COMMENT 'Publico, Privado, Publica',
  `Fecha_creacion` datetime NOT NULL,
  `Fecha_ultima_Actualizacion` datetime NOT NULL,
  `HH` decimal(5,1) DEFAULT '0.0' COMMENT 'Horas hombre con un solo decimal',
  `Contenido` mediumtext COLLATE utf8mb4_unicode_ci COMMENT 'Texto enriquecido con soporte de imagenes incrustadas',
  `URL` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Texto con una URL valida',
  PRIMARY KEY (`Novedad_ID`),
  KEY `fk_novedades_solicitud` (`Solicitud_ID`),
  KEY `fk_novedades_tipo` (`Novedad_Tipo`),
  CONSTRAINT `fk_novedades_solicitud` FOREIGN KEY (`Solicitud_ID`) REFERENCES `Solicitudes` (`Solicitud_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_novedades_tipo` FOREIGN KEY (`Novedad_Tipo`) REFERENCES `Tipos_de_novedad` (`Codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Objetivos`
--

DROP TABLE IF EXISTS `Objetivos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Objetivos` (
  `id_objetivo` int NOT NULL AUTO_INCREMENT,
  `Codigo_usuario` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Mes` int NOT NULL,
  `Año` int NOT NULL,
  `Objetivo` text COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id_objetivo`),
  CONSTRAINT `Objetivos_chk_1` CHECK ((`Mes` between 1 and 12))
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Orden_x_Estados`
--

DROP TABLE IF EXISTS `Orden_x_Estados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Orden_x_Estados` (
  `Orden_x_Estados_ID` int NOT NULL AUTO_INCREMENT,
  `Solicitud_ID` int NOT NULL,
  `Codigo_Estado` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `orden` int NOT NULL DEFAULT '1',
  PRIMARY KEY (`Orden_x_Estados_ID`),
  KEY `fk_oxe_solicitud` (`Solicitud_ID`),
  KEY `fk_oxe_estado` (`Codigo_Estado`),
  CONSTRAINT `fk_oxe_estado` FOREIGN KEY (`Codigo_Estado`) REFERENCES `Estados` (`Codigo`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_oxe_solicitud` FOREIGN KEY (`Solicitud_ID`) REFERENCES `Solicitudes` (`Solicitud_ID`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Permisos`
--

DROP TABLE IF EXISTS `Permisos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Permisos` (
  `PErmisos_ID` int NOT NULL AUTO_INCREMENT,
  `Codigo_usuario` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Permiso` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'USUARIO',
  `Nombre` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`PErmisos_ID`),
  UNIQUE KEY `Codigo_usuario` (`Codigo_usuario`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Relacion_entre_Solicitudes`
--

DROP TABLE IF EXISTS `Relacion_entre_Solicitudes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Relacion_entre_Solicitudes` (
  `Relacion_ID` int NOT NULL AUTO_INCREMENT,
  `Solicitud1` int NOT NULL,
  `Relacion_Tipo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Solicitud2` int NOT NULL,
  `Fecha_De_alta` datetime NOT NULL,
  PRIMARY KEY (`Relacion_ID`),
  KEY `fk_relacion_solicitud1` (`Solicitud1`),
  KEY `fk_relacion_solicitud2` (`Solicitud2`),
  KEY `fk_relacion_tipo` (`Relacion_Tipo`),
  CONSTRAINT `fk_relacion_solicitud1` FOREIGN KEY (`Solicitud1`) REFERENCES `Solicitudes` (`Solicitud_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_relacion_solicitud2` FOREIGN KEY (`Solicitud2`) REFERENCES `Solicitudes` (`Solicitud_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_relacion_tipo` FOREIGN KEY (`Relacion_Tipo`) REFERENCES `Tipos_de_relacion` (`Codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Solicitudes`
--

DROP TABLE IF EXISTS `Solicitudes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Solicitudes` (
  `Solicitud_ID` int NOT NULL AUTO_INCREMENT,
  `Solicitud_codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fecha_creacion` datetime NOT NULL,
  `fecha_ultima_modificacion` datetime NOT NULL,
  `Usuario_creacion` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Asignado_a` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `Solicitante` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titulo` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` mediumtext COLLATE utf8mb4_unicode_ci COMMENT 'Texto enriquecido con soporte de imagenes incrustadas',
  `Fecha_de_Necesidad` date DEFAULT NULL,
  `solución_propuesta` mediumtext COLLATE utf8mb4_unicode_ci COMMENT 'Texto enriquecido con soporte de imagenes incrustadas',
  `Resumen_estado` mediumtext COLLATE utf8mb4_unicode_ci COMMENT 'Texto enriquecido con soporte de imagenes incrustadas',
  `Estado` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `solicitud_tipo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Herramienta` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `Area` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `Seguidores` text COLLATE utf8mb4_unicode_ci COMMENT 'Lista de usuarios o correos separados por comas',
  `Objetivo` int DEFAULT NULL,
  PRIMARY KEY (`Solicitud_ID`),
  UNIQUE KEY `Solicitud_codigo` (`Solicitud_codigo`),
  KEY `fk_solicitudes_estado` (`Estado`),
  KEY `fk_solicitudes_tipo` (`solicitud_tipo`),
  KEY `fk_solicitudes_herramienta` (`Herramienta`),
  KEY `fk_solicitudes_area` (`Area`),
  KEY `fk_solicitudes_objetivo` (`Objetivo`),
  CONSTRAINT `fk_solicitudes_area` FOREIGN KEY (`Area`) REFERENCES `Areas` (`Codigo`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_solicitudes_estado` FOREIGN KEY (`Estado`) REFERENCES `Estados` (`Codigo`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_solicitudes_herramienta` FOREIGN KEY (`Herramienta`) REFERENCES `Herramientas` (`Codigo`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_solicitudes_objetivo` FOREIGN KEY (`Objetivo`) REFERENCES `Objetivos` (`id_objetivo`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_solicitudes_tipo` FOREIGN KEY (`solicitud_tipo`) REFERENCES `Tipos_de_solicitud` (`Codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Sprints`
--

DROP TABLE IF EXISTS `Sprints`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Sprints` (
  `Sprint_ID` int NOT NULL AUTO_INCREMENT,
  `Fecha_desde` date NOT NULL,
  `Fecha_hasta` date NOT NULL,
  `Numero` int NOT NULL,
  PRIMARY KEY (`Sprint_ID`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tableros`
--

DROP TABLE IF EXISTS `Tableros`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Tableros` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tipos_de_estado`
--

DROP TABLE IF EXISTS `Tipos_de_estado`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Tipos_de_estado` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tipos_de_novedad`
--

DROP TABLE IF EXISTS `Tipos_de_novedad`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Tipos_de_novedad` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tipos_de_relacion`
--

DROP TABLE IF EXISTS `Tipos_de_relacion`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Tipos_de_relacion` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tipos_de_solicitud`
--

DROP TABLE IF EXISTS `Tipos_de_solicitud`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Tipos_de_solicitud` (
  `Codigo` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`Codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping routines for database 'myjira_db'
--
SET @@SESSION.SQL_LOG_BIN = @MYSQLDUMP_TEMP_LOG_BIN;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-17 16:37:19
